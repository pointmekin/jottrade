# Security policy

## Report a problem in private

Do not open a public issue, discussion or pull request for a security problem.

Use private vulnerability reporting on GitHub:

1. Open the [Security tab](https://github.com/pointmekin/jottrade/security) of the repository.
2. Select **Report a vulnerability**. You need a GitHub account.
3. Fill in the form and submit it.

Only you and the maintainers can see the report. You can continue the conversation there.

## What to include

- What a person can do with the problem, and which data it affects.
- The steps to reproduce it, with synthetic data.
- Where you found it: the hosted app, or your own server. For your own server, add the image version or the commit.
- The browser or the settings, if they matter.
- A possible fix, if you know one.

Do not include passwords, API keys or the data of another person.

## How to test

Test on your own copy with synthetic data. [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/self-hosting.md](docs/self-hosting.md) describe how to run one. Do not try to read or change the data of other people, and do not overload the hosted app.

## Which version gets fixes

| Version | Gets security fixes |
| --- | --- |
| The hosted app | Yes. It runs the latest `main`. |
| The latest `main` | Yes |
| The latest [release](https://github.com/pointmekin/jottrade/releases), when there is one | Yes, in a new release |
| An older release or commit | No. Update to the latest version. |

If you host JotTrade yourself, follow the update steps in [docs/self-hosting.md](docs/self-hosting.md).
