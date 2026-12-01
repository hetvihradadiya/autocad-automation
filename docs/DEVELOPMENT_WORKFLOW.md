# Development workflow

1. Branch from `main` with `feature/<topic>`.
2. Use npm only; install with `npm install`.
3. Keep provider credentials in ignored `backend/.env` and start in mock mode.
4. Run `npm run dev` to start frontend and backend together.
5. Run `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, and `npm run format:check`.
6. Review `git diff` and `git status` for secrets and generated files.
7. Commit with a conventional message. Husky runs lint-staged on pre-commit; do not bypass it.

When changing provider integration, consult the current official API documentation and test live calls only after explicit authorization. Record the actual test result rather than inferring connectivity from configuration.
