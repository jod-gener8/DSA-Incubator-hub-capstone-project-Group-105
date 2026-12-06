# Security Checklist

- [ ] Keep `AUTH_SECRET` and `TICKET_SECRET` out of source control. Configure separate random values of at least 32 characters in the deployment environment.
- [ ] Ticket tokens contain only a booking reference and issue time, and are signed with HMAC-SHA256 using the ticket-only secret.
- [ ] Passwords are stored as scrypt hashes; login tokens are separately signed and role-checked by the server.
- [ ] Check-in accepts only valid, paid tickets for the requested event. A conditional database update admits at most one scan.
- [ ] Login and check-in requests are rate-limited per client IP.
- [ ] Responses set CSP, `X-Content-Type-Options: nosniff`, and `Referrer-Policy`.
- [ ] Keep dependencies updated and run `npm test` locally and through GitHub Actions before merging.
- [ ] Deploy behind HTTPS. The local development server does not terminate TLS.
