# Changelog

## 4.2.0

- `charts catalog create` and `charts catalog clone` refuse a `--path` that is the Charts root or lies inside it, after resolving `..` and symbolic links, with the error code `usage`. A catalog must lie outside the Charts root.
- `charts catalog list --json` reports `inside_charts_root` for each catalog: true when its path is the Charts root or lies inside it. The text output prints one warning line for each such catalog.
