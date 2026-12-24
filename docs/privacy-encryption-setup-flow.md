# Encrypted Vault setup

New accounts begin in `vault_setup_required`. The browser creates the Vault
key, passphrase wrapper, and recovery code wrapper locally, then sends only
wrapped-key material to the backend. After initialization, the account enters
the `encrypted` state and financial reads and writes use the encrypted
authority. The new Vault opens straight away with the keys the browser just
made; the user doesn't unlock it again. The recovery code format is in
`privacy.md`.

The screens are the setup flow at `/onboarding` ([onboarding.md](onboarding.md)).
The Vault is first wrapped with a random placeholder passphrase. The person then
turns on Quick Unlock, which leaves the placeholder in place, or sets their own
passphrase, which replaces the placeholder's wrapper.

There is no plaintext financial migration or legacy route fallback. Existing
financial recovery is handled through the documented CSV workflow before Vault
setup; migration staging and cutover endpoints are retired.
