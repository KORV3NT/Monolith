# Security

## Reporting a vulnerability

Do not open a public issue. Use **Security > Report a vulnerability** on the repository page: the message stays private until the fix.

Describe the problem, how to reproduce it and its possible consequences. Do not include a Steam key, a token, or a launcher file containing credentials.

Only the latest published version receives fixes.

## What Monolith does

- It reads launcher files and registry keys, and never modifies them.
- The optional Steam key is encrypted by Windows (DPAPI). It is sent to Steam in a header, never in a URL, and is neither displayed nor exported.
- The interface is isolated from the system: no Node.js, no network access, and a closed list of allowed commands.
- Updates only come from this repository's releases, over HTTPS. The installer is deleted if its SHA-256 does not match the one GitHub publishes, and it only runs after you click.
