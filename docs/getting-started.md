# Getting started

This guide takes a new [Catalog owner](../GLOSSARY.md#people) from a fresh install to a checked [Named catalog](../GLOSSARY.md#catalog-entries) with a first entry. It covers the first machine and every further machine that uses the same catalog.

The examples use the catalog name `services`, the System `shop`, the Repository `shop-storefront`, and the remote `https://example.com/charts-services.git`. Replace them with your own names.

## Before you start

You need:

- **Node 26 or later.** `package.json` requires it in `engines`. With an older Node, `charts` stops with the error code `unsupported-runtime`.
- **Git** on `PATH`.
- **An empty Git remote for the catalog**, for example a new repository on your Git host with no README and no first commit. Charts pushes the catalog's first commit there with your first write. Do not put credentials in the remote URL; use your usual Git credential setup.
- **A local clone of a code repository** to record, for example `~/code/shop/shop-storefront`. Charts reads its Git data locally and never contacts its remote.

Charts keeps two things on each machine and never syncs them:

- **The catalog registry** maps catalog names to local folders and remotes. It lives at `${XDG_CONFIG_HOME:-~/.config}/nautilus-charts/catalogs.json`.
- **The local path map** of each catalog maps Repository IDs to folders on this machine. It lives at `local/paths.toml` inside the catalog folder, and the catalog's own `.gitignore` keeps it out of Git.

Each machine therefore registers its catalogs and records its own local paths. Only the catalog entries and `tags.toml` travel through the remote.

## Set up Charts

Install Charts and link the `charts` command as the [README Setup](../README.md#setup) shows. Then check it:

```bash
charts --version
```

Run the commands below from the Charts root, the folder where you cloned `nautilus-charts`.

## First machine

You choose where each catalog repository lives and pass that folder as `--path`. A relative path resolves against the current directory, and a catalog must not lie inside the Charts root: Charts refuses such a path. Because these commands run from the Charts root, the steps below use an absolute path. The folder `~/charts/services` is only an example outside the Charts root.

1. Create the catalog. Charts makes an empty catalog repository in `~/charts/services`, sets its `origin` remote, and registers it on this machine:

   ```bash
   charts catalog create services --path ~/charts/services --remote https://example.com/charts-services.git
   ```

   Charts prints `Created catalog services`.

2. Confirm the registration and check the empty catalog:

   ```bash
   charts catalog list
   charts check --catalog services
   ```

   `catalog list` prints the name, local path, and remote. `check` prints `check: ok`. Until you record a local path, it also warns `the local paths are missing; local path checks were skipped`.

3. Add a first System:

   ```bash
   charts add system shop --catalog services --data '{"description":"Online shop system."}'
   ```

   Charts prints `Created system shop; validation ok`, commits the entry in the catalog, and pushes it to the remote. This first push fills the empty remote. The local-path warning from step 2 can appear again; it goes away once step 4 records a path.

4. Add a first Repository in that System and record where it is on this machine:

   ```bash
   charts add repository shop-storefront --catalog services \
     --data '{"description":"Storefront web app.","system":"shop"}' \
     --local-path ~/code/shop/shop-storefront
   ```

   The local path must be the root of a Git repository. Charts writes it to the catalog's local path map, not to the entry.

5. Check the catalog and find the entries again:

   ```bash
   charts check --catalog services
   charts find storefront --catalog services
   charts show shop-storefront
   ```

   `check` prints `check: ok`. `find` lists `repository shop-storefront`. `show` prints the entry with `local_path=…` and `local_path_status=ok`.

## Further machine

On every further machine, clone the catalog from its remote instead of creating it. Install and link Charts first, as in [Set up Charts](#set-up-charts).

1. Clone the catalog into a folder outside the Charts root, here the example `~/charts/services`, and register it on this machine:

   ```bash
   charts catalog clone services --path ~/charts/services --remote https://example.com/charts-services.git
   ```

2. The entries arrived with the clone, but this machine has no local paths yet. `charts show shop-storefront` reports `local_path_status=not configured`. Record the path of this machine's clone:

   ```bash
   charts set shop-storefront --catalog services --local-path ~/code/shop/shop-storefront
   ```

   Charts prints `No change to repository shop-storefront` because the entry itself stays the same; the path goes to this machine's local path map.

3. Check the result:

   ```bash
   charts show shop-storefront
   charts check --catalog services
   ```

   `show` now prints this machine's `local_path` with `local_path_status=ok`.

## Add the union rule to an existing catalog

A catalog made with `charts catalog create` already tracks a `.gitattributes` file that keeps both lines when two people add different tags at the same time. A catalog that was created earlier lacks it. In that catalog's folder, add the line, commit it, and sync:

```bash
cd ~/charts/services
echo "tags.toml merge=union" >> .gitattributes
git add .gitattributes
git commit -m "Merge tags.toml lines from both sides"
charts catalog sync services
```

## Run `charts check` in CI

Run `charts check` on a catalog's pull or merge requests so a broken entry is caught before it is merged. The check needs Charts, a clone of every catalog the entries link to, and the catalog under test. The two example workflows set this up:

- [GitHub Actions](../examples/ci/github-charts-check.yml)
- [GitLab CI](../examples/ci/gitlab-charts-check.yml)

Both read the variable `CHARTS_CATALOGS`, one `<name>=<remote>` per line, for example:

```text
services=https://example.com/charts-services.git
shared=https://example.com/charts-shared.git
```

They clone and register each listed catalog with `charts catalog clone`, check out the commit under test in the catalog that `CHARTS_CATALOG` names, and run `charts check --catalog <name>` on it. `check` exits with 3 when the catalog has errors, which fails the job. CI never writes, so the sync warning that a detached checkout prints is expected.

## Split catalogs per team or domain

One catalog is enough while a few people write to it. Entries are one file each, so concurrent writes to different entries merge without a conflict, and a conflict on one entry stops with a clear error. Split into several catalogs when a catalog gets many writers, when teams want to review their own entries, or when a domain has entries that other teams should not see. Create one catalog for each team or domain with `charts catalog create`, and register the ones that a machine needs.

Links between catalogs work as follows. Entry IDs are unique across all registered catalogs, so a Repository's `depends-on` list can name an entry in another catalog by its ID. A Repository's `system` link must name a System in the same catalog. A check of one catalog needs the other catalogs it links to registered on the same machine, so list them all in `CHARTS_CATALOGS` in CI.

## Next steps

- Ask an agent to find or change entries. The [charts skill](../.agents/skills/charts/SKILL.md) tells it how.
- Read [docs/structure.md](structure.md) for entry fields, IDs, tags, sync rules, and every `charts` command.
- Run `charts describe --json` for the full command contract.
