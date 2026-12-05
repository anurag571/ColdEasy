# DNS cutover

Before switching nameservers to Cloudflare, recreate these records there as DNS only (not proxied):

- `send.notify` MX
- `send.notify` TXT
- `resend._domainkey.notify` TXT

They authenticate mail from `notify.coldeasy.in`. If they are missing when the nameservers change, lead alerts stop sending.
