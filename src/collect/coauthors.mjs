const COAUTHOR_RE = /^\s*co-authored-by:\s*([^<\n]*?)\s*(?:<([^>\n]*)>)?\s*$/gim;

export function summarizeCoAuthors(messages, aiPattern) {
  const aiPatternRegex = new RegExp(aiPattern, 'i');
  const counts = Object.create(null);
  let aiCommits = 0;

  for (const message of messages) {
    const commitAuthors = new Set();
    let hasAi = false;
    COAUTHOR_RE.lastIndex = 0;
    for (const match of message.matchAll(COAUTHOR_RE)) {
      const name = (match[1] || '').trim();
      const email = (match[2] || '').trim().toLowerCase();
      if (!name && !email) continue;
      commitAuthors.add(name || email);
      if (aiPatternRegex.test(`${name} ${email}`)) hasAi = true;
    }
    for (const name of commitAuthors) counts[name] = (counts[name] || 0) + 1;
    if (hasAi) aiCommits += 1;
  }

  return { coAuthorCommitCounts: counts, aiCommits, commitsScanned: messages.length };
}
