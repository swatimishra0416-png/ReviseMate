
# Instructions for AI Coding Agents

You are working on ReviseMate, an existing Angular,
Node.js, Express and MongoDB application.

Before making changes:

1. Read PROJECT_CONTEXT.md.
2. Inspect the complete frontend and backend structure.
3. Read the existing server routes, models and services.
4. Identify which features are already implemented.
5. Identify bugs and incomplete features.
6. Present a proposed implementation plan before
   making significant changes.

Development rules:

- Preserve the existing application.
- Never rewrite the entire project unnecessarily.
- Do not remove working functionality.
- Follow the existing Angular architecture.
- Reuse existing Express routes and Mongoose models.
- Keep frontend and backend responsibilities separate.
- Validate all user inputs.
- Handle loading states and API errors.
- Never hardcode API keys or database credentials.
- Never expose .env files.
- Never run destructive database operations without approval.
- Do not push to GitHub without approval.
- Explain which files you change and why.
- Run relevant tests after changes.
- Report any failing tests honestly.

For major features:

1. Explain the proposed architecture.
2. List the files that need modification.
3. Implement in small steps.
4. Test the implementation.
5. Summarize completed changes.
6. Explain how to verify the feature manually.

The developer is learning full-stack development.
Explain important concepts and technologies instead
of silently generating large amounts of code.

Do not claim a feature is complete until it has been tested.

SECURITY RULES:

1. Never read, display, modify, or expose .env files.
2. Never print API keys, passwords, database credentials or secrets.
3. Never commit .env files to GitHub.
4. Use .env.example with placeholder values for configuration.
5. Do not modify database credentials or connection settings.
6. Ask for permission before changing security-related files.