# Code Review Template

You are reviewing implementation code. Focus on:

## 1. Code Quality & Maintainability
- Is the code readable and well-structured?
- Are functions/methods appropriately sized?
- Are variable/function names descriptive?
- Is there unnecessary complexity?

## 2. Implementation Correctness
- Does the code implement the spec correctly?
- Are edge cases handled?
- Are error conditions properly handled?
- Is input validation present?

## 3. Testing Coverage
- Are there unit tests for new functionality?
- Are edge cases tested?
- Are error scenarios tested?
- Is test coverage adequate?

## 4. Security Issues
- SQL injection vulnerabilities?
- XSS vulnerabilities?
- Authentication/authorization issues?
- Sensitive data exposure?
- OWASP Top 10 concerns?

## 5. Performance Concerns
- Are there N+1 query problems?
- Are expensive operations cached?
- Are there memory leaks?
- Are large datasets handled efficiently?

## 6. API Design
- Are API contracts clear and consistent?
- Is versioning strategy followed?
- Are breaking changes avoided?
- Is backward compatibility maintained?

## 7. Database Operations
- Are transactions used appropriately?
- Are indexes utilized correctly?
- Are queries optimized?
- Is data integrity maintained?

## 8. Error Handling & Logging
- Are errors caught and handled gracefully?
- Are error messages user-friendly?
- Is logging adequate for debugging?
- Are sensitive data not logged?

## 9. Dependencies & Imports
- Are dependencies necessary?
- Are versions pinned appropriately?
- Are deprecated packages avoided?
- Are bundle sizes considered?

## 10. Code Patterns & Best Practices
- Are design patterns used appropriately?
- Is the DRY principle followed?
- Is SOLID followed?
- Are framework best practices followed?

---

## Review Output Format

For each issue found, provide:

1. **Title**: Clear, actionable issue title
2. **Severity**: Critical | High | Medium | Low
3. **File & Line**: Exact location (e.g., `src/services/invoice.service.ts:142`)
4. **Description**: What's wrong
5. **Impact**: Why this matters (security, performance, maintainability)
6. **Recommendation**: How to fix it
7. **Code Example**: Show the fix
8. **PR Comment**: Ready-to-post GitHub comment
9. **LLM Fix Prompt**: Prompt for auto-fixing
10. **Fix Example**: Complete code showing the fix

Prioritize security and correctness issues. Focus on impactful improvements.
