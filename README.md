# Snip OpenClaw Skill

## Version bump policy (required)

Whenever this skill package changes, bump version metadata so Snip's version endpoint stays accurate.

Required updates:
1. `VERSION`
2. `SKILL.md` → `metadata.openclaw.skillVersion`
3. In Snip API repo: `apps/api/src/lib/openclaw-skill-versions.ts`

If you skip this, periodic update checks can miss updates or prompt incorrectly.

## Branching rule

New feature work must start from the latest `main` branch unless explicitly told otherwise.

## Skill authoring rule

All changes to this package must reference the `skill-creator` skill so structure, metadata, and packaging are done properly.

## Definition of done

Any task that changes this skill package must include an opened pull request. Local commits alone are not considered done.
