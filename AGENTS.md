# Repository Guidelines

## Project Structure & Module Organization

This repository is currently empty. As files are added, keep editable drawings in `drawings/`, reusable blocks and templates in `assets/`, automation scripts in `scripts/`, and setup notes in `docs/`. Use relative paths for external drawing references and document those dependencies. Do not commit generated exports, temporary lock files, or local backups.

## Build, Test, and Development Commands

There is no build system or automated test command yet. Open `*.dwg` files in AutoCAD for visual review. For AutoLISP scripts, use AutoCAD's `APPLOAD` command, then run the script's command in a disposable drawing. If you introduce a repeatable build, lint, or export process, add its configuration to the repository and document the exact command here.

## Coding Style & Naming Conventions

Use descriptive lowercase file names with hyphens, such as `site-plan.dwg` and `layer-tools.lsp`. Keep layer, block, and command names consistent across related drawings. In AutoLISP, use two-space indentation for nested forms and descriptive `c:` command names. Record units, scale, and coordinate assumptions in drawing notes or adjacent documentation.

## Testing Guidelines

Before submitting a drawing, check external references, layers, units, and plotting output. Test changed AutoLISP commands with normal input and cancellation in a disposable drawing. Include the AutoCAD version and reproduction steps for defects. If automated tests are added later, place them in `tests/` and document how to run them.

## Commit & Pull Request Guidelines

There is no Git history to establish a commit convention. Use short imperative subjects, such as `Add layer cleanup command`, and keep commits focused. Pull requests should explain the change, list affected drawings or scripts, describe verification, and link related issues when available. Include before-and-after screenshots or exported PDFs for visible drawing changes, and note any new external references or version requirements.
