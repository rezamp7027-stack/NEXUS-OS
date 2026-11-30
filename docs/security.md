# Security Baseline

- Keep the GitHub repository free of credentials and personal data.
- Use environment-managed secrets; never place service-role or secret keys in browser code or notebook literals.
- Enable RLS on every exposed application table.
- Grant only minimum table and function privileges required.
- Do not trust user-editable metadata for authorization.
- Require explicit approval for destructive, financial or externally visible actions.
- Audit privileged changes and agent actions.
- Rotate any credential accidentally committed; deleting the file alone is insufficient.
- Keep production and development projects separate.
