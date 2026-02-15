# Contributing to Argus

Thanks for your interest in contributing to Argus! Here's how to get started.

## Development Setup

```bash
git clone https://github.com/sahil1807/argus-review.git
cd argus-review
npm install
```

### CLI Development

```bash
cd packages/cli
npm run dev          # Run directly with tsx
npm run build        # Compile TypeScript
npm test             # Run tests
npm run watch        # Watch mode
```

### VSCode Extension Development

```bash
cd packages/vscode
npm run compile      # Compile TypeScript
npm run watch        # Watch mode
# Press F5 in VSCode to launch Extension Development Host
```

## Making Changes

1. Fork the repository
2. Create a feature branch: `git checkout -b feat/my-feature`
3. Make your changes
4. Run tests: `npm test` from the root
5. Commit with a clear message
6. Push and open a Pull Request

## Code Style

- TypeScript strict mode
- Use existing patterns in the codebase
- Keep functions focused and small
- Add tests for new functionality

## Reporting Issues

- Use GitHub Issues
- Include steps to reproduce
- Include your environment (OS, Node version, AI tool version)
- Include relevant error output

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
