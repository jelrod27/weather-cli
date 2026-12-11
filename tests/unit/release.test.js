import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getReleasePlan,
  isReleaseWorthy,
  writeReleaseMetadata
} from '../../scripts/prepare-release.js';

const commit = 'a'.repeat(40);
const older = 'b'.repeat(40);

function plan(overrides = {}) {
  return getReleasePlan({
    baseVersion: '0.5.0',
    registry: {
      'dist-tags': { latest: '0.3.60' },
      versions: { '0.3.60': { gitHead: older } }
    },
    tags: ['v0.5.0'],
    commit,
    isAncestor: () => true,
    ...overrides
  });
}

describe('automatic release versions', () => {
  it('starts above the existing GitHub release even when npm is behind', () => {
    expect(plan()).toEqual({ version: '0.5.1', shouldPublish: true, distTag: 'latest' });
  });

  it('increments the highest published patch rather than the source baseline', () => {
    expect(
      plan({
        registry: {
          'dist-tags': { latest: '0.5.9' },
          versions: { '0.5.9': { gitHead: older }, '0.5.10': { gitHead: older } }
        }
      }).version
    ).toBe('0.5.11');
  });

  it.each(['0.6.0', '1.0.0'])('honors a deliberate bump to %s', (baseVersion) => {
    expect(plan({ baseVersion }).version).toBe(baseVersion);
  });

  it('uses the baseline for a version line with no existing tag or publication', () => {
    expect(plan({ tags: [] }).version).toBe('0.5.0');
  });

  it('ignores prereleases when advancing the stable version', () => {
    expect(plan({ tags: ['v0.5.0', 'v1.0.0-beta.1'] }).version).toBe('0.5.1');
  });

  it('reuses a publication for the same commit after a partial failure', () => {
    expect(
      plan({
        registry: {
          'dist-tags': { latest: '0.5.1' },
          versions: { '0.5.1': { gitHead: commit } }
        }
      })
    ).toEqual({ version: '0.5.1', shouldPublish: false, distTag: 'latest' });
  });

  it('does not move latest backwards when an older commit finishes CI later', () => {
    expect(plan({ isAncestor: () => false }).distTag).toBe('historical');
  });

  it('stops when ancestry cannot be determined', () => {
    expect(() =>
      plan({
        isAncestor: () => {
          throw new Error('Unknown commit');
        }
      })
    ).toThrow('Unknown commit');
  });

  it.each(['0.5.01', 'v0.5.0', '0.5.0-beta.1'])('rejects baseline %s', (baseVersion) => {
    expect(() => plan({ baseVersion })).toThrow('stable version');
  });

  it('rejects malformed registry data rather than reusing an existing version', () => {
    expect(() => plan({ registry: {} })).toThrow('registry');
  });

  it('rejects an untrusted gitHead before passing it to git', () => {
    expect(() =>
      plan({
        registry: {
          'dist-tags': { latest: '0.5.0' },
          versions: { '0.5.0': { gitHead: '--help' } }
        }
      })
    ).toThrow('source commit');
  });

  it('versions the packed manifest and both lockfile roots without changing dependencies', () => {
    const directory = mkdtempSync(join(tmpdir(), 'weather-release-'));
    const dependencies = { example: '^1.2.3' };
    try {
      writeFileSync(
        join(directory, 'package.json'),
        JSON.stringify({ name: 'weather-cli-16bit', version: '0.5.0', dependencies })
      );
      writeFileSync(
        join(directory, 'package-lock.json'),
        JSON.stringify({
          version: '0.5.0',
          lockfileVersion: 3,
          packages: {
            '': { version: '0.5.0', dependencies },
            'node_modules/example': { version: '1.2.3', integrity: 'unchanged' }
          }
        })
      );
      writeReleaseMetadata(directory, '0.5.1', commit);
      expect(JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))).toEqual({
        name: 'weather-cli-16bit',
        version: '0.5.1',
        gitHead: commit,
        dependencies
      });
      expect(JSON.parse(readFileSync(join(directory, 'package-lock.json'), 'utf8'))).toEqual({
        version: '0.5.1',
        lockfileVersion: 3,
        packages: {
          '': { version: '0.5.1', dependencies },
          'node_modules/example': { version: '1.2.3', integrity: 'unchanged' }
        }
      });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('release gating', () => {
  const skipped = { version: null, shouldPublish: false, distTag: 'latest' };

  it.each([
    ['docs: backfill the changelog'],
    ['chore(deps): bump the npm-minor-patch group'],
    ['chore(ci): stop automatic incremental reviews'],
    ['test: smoke test the installed package'],
    ['ci: shard Chromium across runners'],
    ['build: pin workflow actions'],
    ['style: reformat the README'],
    ['refactor: extract the status formatter']
  ])('skips a merge that only contains %s', (message) => {
    expect(plan({ commits: [message] })).toEqual(skipped);
  });

  it.each([
    ['feat: add a marine command'],
    ['fix(status): honor --no-emoji'],
    ['perf: cache geocoding results'],
    ['revert: undo the marine command'],
    ['fix(cli)!: drop Node 20']
  ])('publishes a patch for %s', (message) => {
    expect(plan({ commits: [message] })).toEqual({
      version: '0.5.1',
      shouldPublish: true,
      distTag: 'latest'
    });
  });

  it('publishes a breaking change declared in the message footer', () => {
    const message = 'chore: align the runtime\n\nBREAKING CHANGE: Node 20 is unsupported.';
    expect(plan({ commits: [message] }).shouldPublish).toBe(true);
  });

  it('publishes when any commit in the range qualifies', () => {
    const commits = ['docs: describe the flag', 'fix(status): honor --no-emoji', 'chore: tidy'];
    expect(plan({ commits }).shouldPublish).toBe(true);
  });

  it('releases a deliberate bump even when the commits would not qualify', () => {
    expect(plan({ baseVersion: '0.6.0', commits: ['docs: describe the flag'] })).toEqual({
      version: '0.6.0',
      shouldPublish: true,
      distTag: 'latest'
    });
  });

  it('releases when no commit list was supplied', () => {
    expect(plan({ commits: undefined }).shouldPublish).toBe(true);
  });

  it('does not treat a release type inside the body as the commit type', () => {
    expect(plan({ commits: ['docs: mention fix: handling'] })).toEqual(skipped);
  });

  it('reuses an existing publication before judging the commits', () => {
    expect(
      plan({
        commits: ['docs: describe the flag'],
        registry: {
          'dist-tags': { latest: '0.5.1' },
          versions: { '0.5.1': { gitHead: commit } }
        }
      })
    ).toEqual({ version: '0.5.1', shouldPublish: false, distTag: 'latest' });
  });
});

describe('isReleaseWorthy', () => {
  it('recognizes each release type and nothing else', () => {
    expect(isReleaseWorthy(['feat: a', 'docs: b'])).toBe(true);
    expect(isReleaseWorthy(['docs: a', 'chore: b'])).toBe(false);
    expect(isReleaseWorthy([])).toBe(false);
  });
});
