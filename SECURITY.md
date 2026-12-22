# Security policy

SocialSync holds personal information about people who never signed up for it, so please report problems privately.

## Report a problem

Use [**Report a vulnerability**](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/security/advisories/new). Only the maintainers can read it. Please don't open a public issue or pull request.

Say what someone could do, how to reproduce it, and which commit you used. Test only on a project and data that are yours, or on `npm run demo`. Leave real people's details and real keys out of the report.

The project has one maintainer, so there is no promised response time.

## What is covered

The latest code on the default branch, `feature/production-readiness`. There are no releases yet.

Already known, so no report is needed:

- The optional Groq key can be read in the browser. Use it only on your own computer ([#5](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/5)).
- The database rules are tested on a local Postgres, not yet on a live Supabase project ([#7](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/7)).
- `npm run demo` doesn't check who is calling. It is for sample data on your own computer.

[Trust boundaries](docs/security/THREAT-MODEL.md) describes what each part is expected to protect.
