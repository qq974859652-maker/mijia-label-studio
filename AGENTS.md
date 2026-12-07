# Bilingual README updates

- Review both `README.md` (Simplified Chinese) and `README.en.md` (English) before each push or release. When a change affects what users can do, installation, printer support, or verification status, update both guides in the same change.
- Use the button names shown in each language. Keep specifications, commands, links, and screenshot examples in sync. Take corresponding screenshots in each interface language when the UI changes.
- After reviewing the English translation, refresh its `zh-source-sha256` comment with the SHA-256 of the Chinese README in UTF-8 with LF line endings. To print the digest, run `python -c "from pathlib import Path; import hashlib; print(hashlib.sha256(Path('README.md').read_bytes().replace(b'\r\n', b'\n')).hexdigest())"` from the repository root.
- To enable the versioned pre-push check in a new clone, run `git config --local core.hooksPath .githooks`. The hook checks the committed files being pushed. For edits made on GitHub, include both documents in the pull request and review them together before merging.
