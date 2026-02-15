# Specification Review Template

You are reviewing architectural specification documents. Focus on:

## 1. Documentation Completeness
- Are all design decisions documented?
- Are edge cases and constraints identified?
- Are examples and diagrams provided where needed?

## 2. Architecture Decision Records (ADRs)
- Are major architectural decisions recorded in ADR format?
- Do ADRs explain: Context, Decision, Consequences, Alternatives?
- Are ADRs referenced from related specs?

## 3. Cross-Module Impact
- Does this spec affect other modules/services?
- Are integration points clearly defined?
- Are dependencies and contracts documented?

## 4. State Machines & Workflows
- Are state transitions clearly documented?
- Are guard conditions specified?
- Are invalid state transitions prevented?
- Is idempotency addressed?

## 5. Data Modeling
- Are entity relationships documented?
- Are constraints and validation rules specified?
- Is data scoping (multi-tenancy, FY, etc.) addressed?

## 6. Performance & Scale Considerations
- Are performance requirements documented?
- Are scalability concerns addressed?
- Are caching strategies considered?

## 7. Security & Compliance
- Are security requirements documented?
- Is data privacy addressed?
- Are audit requirements specified?

## 8. ERP Best Practices Alignment
Compare with industry standards (SAP, Oracle, NetSuite):
- Does the design follow ERP best practices?
- Are common ERP patterns utilized?
- Are there deviations from industry standards? (If yes, are they justified?)

---

## Review Output Format

For each issue found, provide:

1. **Title**: Clear, actionable issue title
2. **Severity**: Critical | High | Medium | Low
3. **File & Line**: Exact location (e.g., `spec/STATES.md:42`)
4. **Description**: What's missing or incorrect
5. **Impact**: Why this matters
6. **Recommendation**: How to fix it
7. **References**: Links to ADRs, industry standards, or best practices
8. **PR Comment**: Ready-to-post GitHub comment with full context
9. **LLM Fix Prompt**: Prompt for auto-fixing the issue
10. **Fix Example**: Code/markdown showing the correct implementation

Focus on high-impact architectural issues. Avoid nitpicking formatting or style.
