# Personal GitHub Metrics

An interactive dashboard for one contributor's GitHub pull requests, with optional GitLab merge requests. Node.js collects and calculates the data, and [Billboard.js](https://naver.github.io/billboard.js/) renders the charts in a standalone HTML file. Open it directly in a browser, without a local server or an internet connection.

## Try the demo

**[Open the interactive demo](https://prado-rafael.github.io/personal-git-metrics/)** — fictional data, no installation or credentials required.

To generate the same demo locally with Node.js 22.12+ and npm:

```sh
npm ci
npm run build:demo
```

Open `.local/build/demo/index.html` directly in your browser. The demo uses fictional data and requires no token or personal configuration.

## Use your own data

```sh
npm ci  # once, if not already installed
cp dashboard.config.example.json dashboard.config.json
```

**Edit only `dashboard.config.json`** for accounts, scope, period, metric rules and presentation. It is ignored by Git.

| Setting | What it controls |
| --- | --- |
| `github.username`, `github.organization` | Contributor login and optional organization. Counts matching activity across all repositories in that organization visible to the token. Set `organization` to `null` to search across all repositories visible to the token. |
| `gitlab` | Optional. Enable it and set your GitLab username and HTTPS base URL. MRs can come from any project visible to the token. Reviews given are from GitHub only. |
| `period.since` | Required starting date (`YYYY-MM-DD`, inclusive at midnight UTC). The same date is used for GitHub and GitLab collection. |
| `timeZone`, `businessHours` | Local IANA timezone and weekday hours `[start, end)` for active days, after-hours metrics and the heatmap. Weekly and monthly buckets use UTC. |
| `jiraKeyPattern` | Case-insensitive regex applied to PR/MR titles. Use an escaped regex string (e.g. `"\\bDEMO-\\d+\\b"` in JSON), or `null` to disable ticket matching. Prefer project prefixes over broad patterns. |
| `botReviewers`, `aiCoauthorPattern` | Additional reviewer bot logins and a case-insensitive co-author regex. GitHub logins ending in `[bot]` are also treated as bots. |
| `sizeBuckets` | Ordered buckets with exclusive upper limits; the last limit must be `null`. |
| `milestones` | Optional date markers with `date` (YYYY-MM-DD), `label`, and `color` (#RRGGBB). Visual only; they do not change the collection window. |
| `presentation` | Rolling window in weeks and the limits for top repositories and top people. |

`make run` can use your existing `gh` login (`gh auth login --hostname github.com`) and, if GitLab is enabled, your `glab` login for the host in `gitlab.baseUrl`. You can also set `GITHUB_TOKEN` (or `GH_TOKEN`) and `GITLAB_TOKEN` in your shell; these take precedence and do not require the corresponding CLI. Use credentials with access to the repositories and API data you want to count. Never put tokens in the configuration file or browser environment.

```sh
make run     # fetch new data, save the snapshot, generate and open the dashboard
make render  # recalculate and open the dashboard from the last snapshot, offline
```

Use `make render` after changing metric code, chart presentation, or render settings such as the timezone or size buckets. It reads `.local/snapshot.json`, calculates the metrics again, and writes `.local/site/personal/dashboard.html`. It does not need API credentials or run `gh` or `glab`. If your system cannot open the file automatically, open the printed path in your browser. Use `OPEN=true make render` to skip opening it on headless systems.

Use `make run` the first time, to refresh the data, or when collection settings change: GitHub scope, enabled GitLab scope, start date, bot reviewers, or the AI co-author pattern. The command reports progress, and larger scopes can take time and consume API quota. A failed collection leaves the previous snapshot and dashboard intact.

## What's counted

The 29 panels are grouped by topic. The overview shows merges, PRs reviewed, and distinct repositories with merged changes. Click legend items to toggle series, drag on a time chart to zoom, or hover to see values sorted from highest to lowest and formatted to two decimal places.

- Authored changes are merged PRs/MRs. Reviews given can include reviews on open, closed, or merged GitHub PRs after a fresh sync. The dashboard labels review coverage in “About the data”.
- Medians and nearest-rank P90 use observed timings only. For example, no submitted review is not a zero-hour review. Coverage-dependent rates exclude records for which the input is unknown.
- Reviews per authored PR uses a GitHub-only denominator. The rolling ratio divides the two rolling sums rather than averaging weekly ratios.
- The WIP series counts merged changes in the snapshot whose open-to-merge interval overlaps each week (with inclusive boundaries). It is not a count of every currently open PR.
- Review and merge rate definitions follow the dashboard's historical metrics. **Self-merge rate** in that chart means no qualifying human review; **merge ownership** separately uses the recorded merge actor.
- AI counts use configured `Co-authored-by:` trailers and standalone `Agent on behalf of @user` signatures in commit messages. An agent signature without a detected model is counted as `Agent (model not specified)`. Not all AI use leaves these signals.

## Build and privacy

The personal snapshot and HTML are kept out of Git. The snapshot contains normalized PR/MR records; the HTML embeds only computed metrics. Neither contains API tokens, but both can expose private activity. Only share the fictional demo publicly.

Run `npm test` for offline tests. CI builds the demo and tests against Node 22 and 24.

### Publish the fictional demo

Enable the versioned pre-commit hook once per clone (and run `npm ci` if dependencies aren't installed or have changed):

```sh
git config --local core.hooksPath .githooks
```

The hook builds the fictional demo from staged sources and adds the generated `docs/index.html` to the commit. It doesn't read your personal config or snapshot. If the build fails, the commit stops.

In **Settings → Pages**, choose **Deploy from a branch** and select **`main` / `/docs`**. GitHub Pages serves the generated file after a push to `main`, without a custom publishing workflow.
