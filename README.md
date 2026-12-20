# Job Tracker

Your personal job dashboard. Every morning at **7:00 AM Vietnam time** it collects jobs from about 15 job sites and
career pages, keeps the ones that fit your CV, scores each from 0 to 100, and publishes a dark-theme dashboard.

**Your dashboard:** https://minhchien17.github.io/Job-tracking/

Everything runs for free on GitHub. You don't need a server, and you don't need to install anything on your computer.

---

## 1. What you see on the dashboard

| Part | What it means |
|---|---|
| **Match score** (circle) | 0–100. Up to 60 points for CV skills found in the ad (SharePoint, M365, Power Automate, PowerShell, SQL, HAR/log analysis, SLA, escalation…), 25 for the kind of role, 8 for seniority and 7 for location. Roles that require a language you don't list (for example Japanese) lose 15 points. |
| **New today** | The job appeared for the first time in today's run. |
| **Remote / Hybrid / On-site** | On-site and hybrid jobs are only kept if they're in Ho Chi Minh City. |
| **APAC-friendly** | A remote job open to Vietnam or Asia time zones. |
| **Red tag, e.g. "US only"** | A remote job that probably requires you to live in that country. These are hidden unless you tick *Show region-restricted jobs*. |
| **Company type** | Product company · In-house (enterprise IT) · IT outsourcing · BPO / support outsourcing · Recruitment agency. It's detected automatically from a company list and the job text. Hover over the tag to see why. |
| **Industry chips** | For example SaaS, Fintech, Cybersecurity. Click one to filter by it. |
| **HQ / Work address** | Company headquarters (for known companies) and the office address when the ad gives one, with a map link. |
| **posted** (green) | The salary comes from the job ad, converted to VND per month at today's exchange rate. |
| **estimate** (amber) | Market figures from the ITviec salary report, the median of similar jobs on your dashboard, the company's other posted jobs, plus links to Glassdoor, Levels.fyi, ITviec and the TopDev report. |
| **Salary not listed** | The ad gives no salary. These are kept (untick *Include "Salary not listed"* to hide them). |
| **AI fit** | A second opinion from Google Gemini, only shown if you set up step 4. |
| **Source status** | Which sites worked today and which blocked automated access. |

**Buttons on each job:** Apply · Copy job description (paste it into Claude to tailor your CV) · Save · Mark applied ·
Not interested (hides it) · Note. Your marks and notes are saved **in your browser only**. Use **Back up my marks**
now and then, and **Restore** on a new computer.

**Quick views** at the top: Top matches, New today, Remote open to me, Ho Chi Minh City, Salary listed, My saved jobs.
Press <kbd>/</kbd> to jump to search. **Export CSV** downloads the jobs on screen as a spreadsheet.

---

## 2. Setup (already done for you)

These steps were completed while building the app. They're listed here in case you ever need to redo them.

1. The repository **Job-tracking** exists on your GitHub account and is **Public** (GitHub Pages is free only for public repositories).
2. **Settings → Pages → Build and deployment → Source** is set to **GitHub Actions**.
3. The daily schedule is in `.github/workflows/daily.yml`. It starts on its own every day.

> GitHub sometimes starts scheduled runs 5–30 minutes late at busy times. That's normal.
> GitHub pauses schedules in repositories with no activity for 60 days. The app saves its job history every day,
> which counts as activity, so this shouldn't happen.

---

## 3. Run it now (by hand)

1. Open https://github.com/minhchien17/Job-tracking/actions
2. Click **Daily job refresh** on the left.
3. Click **Run workflow** (right side), then the green **Run workflow** button.
4. Wait about 5 minutes until the run shows a green tick ✅, then refresh your dashboard.

If a run shows a red ❌, click it to see which step failed. Source problems (a site blocking access) never fail the
whole run. They only show up in *Source status*.

---

## 4. Optional: turn on the AI second opinion (free)

Each day, up to 30 of the best new jobs get a short "AI fit" comment from Google Gemini.

1. Go to https://aistudio.google.com/apikey and sign in with your Google account.
2. Click **Create API key**, then copy the key.
3. Open https://github.com/minhchien17/Job-tracking/settings/secrets/actions
4. Click **New repository secret**. Name: `GEMINI_API_KEY`. Secret: paste the key. Click **Add secret**.

The next run uses it. Google's free tier is enough for 30 reviews a day. If the limit is reached, the dashboard just shows fewer AI comments.

## 5. Optional: get a daily alert

You get a message each morning listing new jobs that score **70 or more** and that you can apply to. Set up one or both options.

### Telegram (recommended, about 3 minutes)
1. In Telegram, open **@BotFather**, send `/newbot`, and follow the steps. Copy the **token** it gives you.
2. Open your new bot and send it any message, for example "hi".
3. In a browser, open `https://api.telegram.org/bot<TOKEN>/getUpdates`, replacing `<TOKEN>` with your token.
   Find `"chat":{"id":` followed by a number. That number is your **chat ID**.
4. Add two secrets (same page as step 4): `TELEGRAM_BOT_TOKEN` = the token, and `TELEGRAM_CHAT_ID` = the number.

### Email (Gmail)
1. Turn on 2-Step Verification for your Google account, then create an **App password** at https://myaccount.google.com/apppasswords
2. Add the secrets `GMAIL_ADDRESS` (your Gmail address) and `GMAIL_APP_PASSWORD` (the 16-letter app password).
3. Optional: `ALERT_EMAIL_TO` if you want the email sent to a different address.

---

## 6. Change the settings

You can edit files right on GitHub: open the file, click the ✏️ pencil icon, make the change, then click **Commit changes**.
The next run uses the new settings.

| What | File | Field |
|---|---|---|
| Minimum salary (VND/month) | `config/profile.json` | `min_salary_vnd_month` |
| Lowest score that's still kept | `config/profile.json` | `keep_min_score` |
| Score needed for an alert | `config/profile.json` | `alert_min_score` |
| Skills and their points | `config/profile.json` | `skills` |
| Role names that count as a match | `config/profile.json` | `role_families` |
| Text the AI uses to describe you | `config/profile.json` | `summary_for_ai` |
| Companies whose career pages are checked | `config/companies.json` | add the board name to the right list |
| Company type / HQ corrections | `config/company_info.json` | add or edit a company entry |
| Market salary figures | `config/salary_estimates.json` | update when a new report comes out |

**Finding a company's board name:** open the company's careers page and look at the address of a job ad.
- `boards.greenhouse.io/`**`name`** or `job-boards.greenhouse.io/`**`name`** → add `name` to `greenhouse`
- `jobs.lever.co/`**`name`** → `lever`
- `jobs.ashbyhq.com/`**`name`** → `ashby`
- `apply.workable.com/`**`name`** → `workable`
- `jobs.smartrecruiters.com/`**`Name`** → `smartrecruiters`
- **`name`**`.recruitee.com` → `recruitee`

If a name is wrong, *Source status* shows "not found" for it. Nothing else breaks.

---

## 7. Sources and what blocks automated access

| Source | How it's read | Status on 20 Dec 2026 |
|---|---|---|
| Remotive, Remote OK, Himalayas, Jobicy, Arbeitnow | Official public APIs | ✅ Working |
| We Work Remotely | Official RSS feeds | ✅ Working |
| Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee | Official public job-board APIs (one per company) | ✅ Working |
| VietnamWorks | The search service its own website uses (no official public API) | ✅ Working |
| **ITviec** | No public API. Its pages are protected by Cloudflare | ❌ **Blocks automated access** (HTTP 403) |
| **TopDev** | No public API. Its website API refuses outside requests | ❌ **Blocks automated access** (HTTP 403) |
| **TopCV** | No public API. Its pages are protected by Cloudflare | ❌ **Blocks automated access** (HTTP 403) |
| Glassdoor, Levels.fyi | No free API, and they block automated access | Shown as links only (marked *estimate*) |

The dashboard rechecks blocked sites every day, so if one starts allowing access, it shows as OK and its jobs appear.
For the three blocked Vietnamese sites, the quickest workaround is to turn on their own email job alerts for
"SharePoint", "Microsoft 365" and "Technical Support" in Ho Chi Minh City.

---

## 8. Privacy

- The repository is public, so anyone with the link can see the job list and `config/profile.json`
  (your skills summary, **without** phone, email or CV file).
- API keys and passwords you add as **secrets** are encrypted by GitHub and never shown publicly.
- Your Saved / Applied marks and notes never leave your browser.

## 9. For the curious: how it works

`scraper/` (Python, no extra packages) collects → filters (location, salary, relevance) → scores → merges duplicates
→ keeps 30 days of history in `data/history.json` → writes `site/data/jobs.json` → GitHub Pages serves `site/`.
Tests: `python -m unittest tests.test_basic`.
