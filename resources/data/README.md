# Cambodia location artifacts

The authoritative source is `ecommerce-frontend/src/data/cambodiaLocations.js`.
Do not hand-edit the generated JSON files:

- `cambodia-location-codes.json`: existing saved-address ancestry validation.
- `cambodia-locations.json`: full parent hierarchy, canonical values and EN/KH/CN labels for notification display.

After editing the source, run from the repository root:

```sh
node ecommerce-frontend/scripts-address-locations.mjs
node ecommerce-frontend/scripts-address-locations.mjs --check
```

Commit both generated artifacts with the source change. `--check` deterministically
compares their full contents, including the source SHA-256; use it in CI/pre-deploy
validation. Resolver tests also check the source hash. Exported labels are copied
verbatim: English-valued CN fallbacks are intentional, not new translations.

Laravel reads the committed JSON without Node or external requests. The resolver
caches it per PHP process; restart long-lived workers after deploying changed data.
Resolution walks exact canonical/EN names within the previously resolved parent.
Ambiguous/unknown parents stop traversal; missing labels preserve the original
value while still allowing children of a uniquely identified parent to resolve.
No order rows or saved addresses are rewritten. Existing noncanonical spellings
are preserved rather than guessed. An unavailable/invalid artifact falls back to
the original address strings without logging customer addresses.
