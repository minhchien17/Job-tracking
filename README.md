# Job Tracker

Your personal job dashboard. Every night, so it's ready **before 7:00 AM Vietnam time**, it collects jobs from about 15 job sites and
career pages, keeps the ones that fit your CV and were **posted within the last month**, scores each from 0 to 100,
publishes a dashboard (dark, light or auto theme) and emails you any new job scoring above 85.

**Your dashboard:** https://minhchien17.github.io/Job-tracking/

Everything runs for free on GitHub. You don't need a server, and you don't need to install anything on your computer.

### Use it as an app (optional, installs in one click)

The dashboard is also an installable app. It opens in its own window, starts fast, works offline with the last
data it saw, and **updates itself** after every daily run. There is nothing to download or set up.

| Device | How to install |
|---|---|
| Windows or Mac, Chrome or Edge | Open the dashboard and click **⬇ Install app** at the top right (or the install icon in the address bar). |
| Android, Chrome | Tap **Install** at the top, or open the ⋮ menu and choose **Install app** / **Add to Home screen**. |
| iPhone or iPad, Safari | Tap **Install** for the steps: **Share** button → **Add to Home Screen**. |

Long-press (phone) or right-click (desktop) the app icon for shortcuts to **My applications**, **Progress** and **Top matches**.
To remove it, uninstall it like any other app; your marks and notes stay in the browser.

How updates work: each daily run stamps a new version into the app. When you open it, it loads instantly from
the copy on your device, checks for a new version in the background and switches to it on its own. If you are in
the middle of something it shows **"A new version is ready · Refresh"** instead. On a phone, **More → Check for updates**
forces a check.

---

## 1. What you see on the dashboard

| Part | What it means |
|---|---|
| **Match score** (circle) | 0–100. Up to 60 points for CV skills found in the ad (SharePoint, M365, Power Automate, PowerShell, SQL, HAR/log analysis, SLA, escalation…), 25 for the kind of role, 8 for seniority and 7 for location. Roles that require a language you don't list (for example Japanese) lose 15 points, and so do titles that need a background you don't have. The reason is shown under *Company, score breakdown and salary estimates*. |
| **New** | The job appeared since your last visit (or today, on your first visit). |
| **✓ Open to Vietnam** (green) | The ad names Vietnam, or the job is in Vietnam. |
| **Vietnam not confirmed** / **Open to Asia, check Vietnam** (amber) | Remote and open to many countries, but the ad doesn't say whether Vietnam is included. Ask before you spend time on it. |
| **Remote / Hybrid / On-site** | On-site and hybrid jobs are only kept if they're in Ho Chi Minh City. |
| **Red tag, e.g. "US only"** | A remote job that probably requires you to live in that country. These are hidden, and the line above the list says how many. Click **Show** there to see them. |
| **Company type** | Product company · In-house (enterprise IT) · IT outsourcing · BPO / support outsourcing · Recruitment agency. It's detected automatically from a company list and the job text. Hover over the tag to see why. |
| **Industry chips** | For example SaaS, Fintech, Cybersecurity. Click one to filter by it. |
| **HQ / Work address** | Company headquarters (for known companies) and the office address when the ad gives one, with a map link. |
| **posted** (green) | The salary comes from the job ad, converted to VND per month at today's exchange rate. |
| **estimate** (amber) | Market figures from the ITviec salary report, the median of similar jobs on your dashboard, the company's other posted jobs, plus links to Glassdoor, Levels.fyi, ITviec and the TopDev report. |
| **Salary not listed** | The ad gives no salary. These are kept (untick *Include "Salary not listed"* to hide them). |
| **AI fit** | A second opinion from Google Gemini, only shown if you set up step 4. |
| **Source status** | Which sites worked today and which blocked automated access. |

**Buttons on each job:** Apply · Interview prep · Tailor CV · Cover letter · Copy ad (paste it into Claude to tailor your CV) · Save · Applied ·
Hide · Note. On a phone, **More** opens the rest. Hiding or deleting something always offers **Undo**. A saved job stays in your saved list even after the ad is taken down.

Your marks, notes, applications and contacts are saved **in your browser only**, so clearing browser data removes them. The dashboard reminds you to
download a backup every two weeks. Use **⋯ → Back up** and **Restore** (also for moving to a new computer or phone). The backup never contains your keys or passphrase.

**Save a job from any website** (button **+ Save a job**): paste a link from TopCV, ITviec, LinkedIn or anywhere else and it joins your saved jobs or applications.
On a computer, drag the bookmark button from that panel to your bookmarks bar for one-click saving. On Android, install the app and use **Share → Job Tracker**.

**Quick views** at the top: Top matches, New, Remote, Ho Chi Minh City, Vietnam confirmed, Salary listed, Company hiring pages, Saved.
Press <kbd>/</kbd> to jump to search. **Export CSV** downloads the jobs on screen as a spreadsheet.


### My CV (button "My CV")

**My CV** (called *root CV* in the files) is what the whole product is based on: the daily research, match scores, AI review, cover letters and interview prep.
Only a **research profile** is stored, in `cv/root-profile.json`. The CV file and its full text are never saved, because the repository is public.
The profile holds: headline, city, years of experience, seniority, job titles, skills, skill terms, languages, education level,
a short professional summary and 3 achievement sentences used in cover letters. Your name, phone numbers, emails and profile links are never stored there. The name used in cover letters is typed on the same panel and stays on your device.

- **View:** click **My CV** to see every stored field, when it was saved, and the fingerprint of the profile today's jobs were scored with.
- **Replace:** click **Replace my CV** and choose the new file (PDF, Word or text). It's read in your browser and turned into the fields above,
  which you can check and edit. The first time, create a GitHub token that can only change this repository
  (the steps are on screen: fine-grained token → only `Job-tracking` → Contents: Read and write) and paste it. Click **Save as root CV and refresh**.
  A refresh starts right away, and in 5 to 10 minutes all jobs are re-scored against the new profile.
- When you replace it, the matching settings adapt by themselves: skills in `config/profile.json` that the new profile mentions keep their weight,
  the others count less, new skills are added, its job titles become "core" matches and its achievements become the cover-letter highlights.
  While the root profile is still the original one, the hand-tuned `config/profile.json` is used as it is.

### Match another CV (button "Match another CV", temporary)
Upload anyone's CV (PDF, Word .docx or text) or paste it. The dashboard fills in their name, target job titles, skills and city.
Edit those boxes if needed, then click **Find matching jobs**. Every job posted in the last 30 days, from all sources and
all professions (about 5,000 postings), is scored against that CV. Click **← Back to my jobs** to return to your own list.
- It is **temporary**: nothing is saved, it disappears when you reload or close the page, and it never changes My CV or the daily research.
- The CV is read **in your browser only**. Nothing is uploaded, unless you added a Gemini key and click **✨ Read with AI**, which sends the text to Google to read it more accurately.
- The pool comes from the same sources as your dashboard, so it's strongest for office, tech, support, finance and remote roles. The blocked Vietnamese sites are still missing.

### Interview prep (button "◎ Interview prep" on every job)

- **Technical focus:** the technical topics this company's job posts ask for, most-mentioned first, each with a revision checklist you can tick off.
  Topics and checklists live in `config/interview_topics.json`, so you can edit them.
- **Revise first:** skills this job mentions that aren't on your CV.
- **Interview process:** sentences quoted from the company's posts that describe the interview steps, when the posts include them.
- **Company feedback and interview reports:** one-click links to Glassdoor, Indeed, Reddit, Blind and LinkedIn (plus ITviec and Vietnamese review
  searches for Vietnamese companies). These sites block automated reading, so the dashboard links to them instead of copying their reviews.
- **Practice questions:** with a free Gemini key (AI settings), get likely technical questions, scenarios and behavioural questions for that job.

### More tools

- **▤ Tailor CV** (on every job): choose your full CV once (it stays only on your device). You get a version for that job: a summary aimed at the role,
  the most relevant bullets and skills first, and words from the job ad in bold. Edit it on the page and download it as **Word**. With a Gemini key,
  **✨ Rewrite with AI** rephrases it too (it's told not to invent anything, but always read it before sending).
- **Interview prep → 🎤 Start mock interview:** answer the company's likely technical questions one at a time. With a Gemini key an AI interviewer
  scores each answer out of 10 and explains what a strong answer covers; without a key you compare with the checklist and rate yourself.
- **Interview prep → Find a referral:** LinkedIn searches for future teammates, recruiters and people in Vietnam at that company, plus ready
  connection notes (under LinkedIn's 300-character limit) and a referral request.
- **My applications → follow-ups:** applications with no reply after 7 days (and again after 14) are flagged. **✉ Follow-up** drafts a polite email
  that you copy or open in Gmail and send yourself. Nothing is ever sent automatically. Click **I sent it** to pause the reminder for a week.
- **My applications → People who can help:** keep the recruiters and referrals you know at each company, with a status (contacted, replied, referred). They also show in that company's interview prep.
- **Progress:** applications per week, reply rate, which job sites bring replies, which kinds of jobs reply (region, work mode, company type, role type), and a **skill-gap learning plan**:
  the skills your best matches ask for most that aren't on your CV, with free courses and certifications you can tick off.
- **⚑ Red flags** on jobs: reposted or refreshed postings, companies that repost often, vague posts with no salary, recruiters for an unnamed client,
  pay risks (commission-only, fees) and long-open posts. Hover for the reason; **Hide jobs with red flags** is in the sidebar.

### Cover letters (button "✉ Cover letter" on every job)
- **With a free Gemini key** (button **⚙ AI settings**, then get a key at https://aistudio.google.com/apikey): Gemini writes a tailored
  250–350 word letter from the CV and the job ad, in **English or Vietnamese**. It's told to use only facts from the CV, but check every line before sending.
- **Without a key:** you get a ready-to-edit template built from the job, the company and the CV, with a few [brackets] to fill in.
- Buttons: Regenerate, Copy, download as **Word** or **.txt**. Letters use your CV, or the other CV while "Match another CV" is active.
- The key is stored only in your browser. It's separate from the optional `GEMINI_API_KEY` secret in section 4.


---

## 2. Setup (already done for you)

### Make your own copy in 5 minutes (for a friend, or to start again)

1. Sign in to GitHub and open this repository. Click **Fork** (keep it **Public**; GitHub Pages is free only for public repositories).
2. In the copy, open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Open **Actions**, click **I understand my workflows, go ahead and enable them**, then choose **Daily job refresh → Run workflow**.
4. After about 5 minutes the dashboard is at `https://<your-user-name>.github.io/<repository-name>/`. Open it and click **Install app** if you want it as an app.
5. Click **My CV → Replace my CV** to use your own CV for the daily research (it needs a GitHub token; the panel explains how).

Nothing else is needed: no server, no build tools, no paid service. The email alert, Gmail reply tracking and
AI features are optional and are turned on in sections 4–6.

### This copy

These steps were completed while building the app. They're listed here in case you ever need to redo them.

1. The repository **Job-tracking** exists on your GitHub account and is **Public** (GitHub Pages is free only for public repositories).
2. **Settings → Pages → Build and deployment → Source** is set to **GitHub Actions**.
3. The daily schedule is in `.github/workflows/daily.yml`. It starts on its own at 2:17 AM Vietnam time, and again at 5:17 AM as a backup that does nothing if the first run worked.

> GitHub sometimes starts scheduled runs late, by minutes or even hours at busy times. That's why the first run is so early.
> If the data is more than 30 hours old, the dashboard says so at the top.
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

## 5. Turn on the email alert

After each daily run you get **one email** listing every new job with a match score **above 85**.
Each job is emailed only once, and only jobs posted within the last month are included. If no job qualifies, no email is sent.

The app sends the email from your own Gmail, so Google needs an **app password**: a separate 16-letter password that only lets this app send mail.

1. Turn on **2-Step Verification** for your Google account: https://myaccount.google.com/signinoptions/twosv
2. Open https://myaccount.google.com/apppasswords, type a name such as `Job tracker` and click **Create**.
   Copy the 16-letter password Google shows. You won't see it again.
3. Open https://github.com/minhchien17/Job-tracking/settings/secrets/actions and click **New repository secret** twice to add:
   - Name `GMAIL_ADDRESS`, Secret: your Gmail address
   - Name `GMAIL_APP_PASSWORD`, Secret: the 16-letter app password
4. Optional: add `ALERT_EMAIL_TO` if you want the alert sent to a different address (by default it goes to `GMAIL_ADDRESS`).
5. Test it: run the workflow by hand (section 3). The first email arrives within a few minutes if any job scores above 85.

To change the score limit, edit `alert_score_above` in `config/profile.json` (section 7).

---

## 6. Track your applications and Gmail replies

Press **Applied** on any job and it's saved under **My applications** (button at the top right), with the **date and time** you applied.
For jobs you applied to somewhere else, use **+ Add application**. You can filter the list by **In Vietnam / Outside Vietnam** and by status,
add notes and export it to CSV. (The job list has the same **Country** filter in the sidebar.)

Each morning the tracker can also look at your Gmail for replies. It reads only the **subject, sender and date** of emails from the last 90 days,
never the message text. (The one exception is job-alert emails, see the end of this section.) Emails that look like replies from hiring teams (for example "Interview invitation", "Thank you for applying",
"Thư mời phỏng vấn") are matched to the companies you applied to, and the status changes by itself:
Application received → Assessment / test → Interview → Offer or Not selected. You can always change a status by hand.

Because the dashboard is a public website, the email subjects are **locked with a passphrase** before they're published. Only someone who knows
the passphrase can read them, and the dashboard unlocks them on your own device.

To turn it on:

1. Create the Gmail app password and add the `GMAIL_ADDRESS` and `GMAIL_APP_PASSWORD` secrets as in section 5, steps 1 to 3.
   (These same secrets also turn on the daily email alert. To keep the alert off, set `alert_score_above` to `101` in `config/profile.json`.)
2. Make up a long passphrase that you don't use anywhere else, for example four random words: `mango river tiger lantern 2026`.
3. On the same secrets page, click **New repository secret**. Name: `TRACKER_KEY`, Secret: your passphrase.
4. Run the workflow by hand (section 3). When it finishes, open the dashboard, click **My applications**, type the same passphrase and click **Unlock**.
   The browser remembers it, so you only do this once on each device.

**Jobs from alert emails (TopCV and VietnamWorks).** TopCV blocks automated reading of its site, but it can email you new jobs. With the two Gmail secrets set,
the daily run also opens emails from exactly two senders, `jobalert@vietnamworks.com` and `notify@information.topcv.vn`, from the last 3 days, and adds the jobs in them.
Only the job title, company, salary, location and link are kept, without tracking codes. Turn on the job alerts on those two sites for this to find anything.

Applications are stored in your browser. Use **⋯ → Backup** to download them (with your saved jobs and notes) and **Restore** on another device.

---

## 7. Change the settings

You can edit files right on GitHub: open the file, click the ✏️ pencil icon, make the change, then click **Commit changes**.
The next run uses the new settings.

| What | File | Field |
|---|---|---|
| Minimum salary (VND/month) | `config/profile.json` | `min_salary_vnd_month` |
| Lowest score that's still kept | `config/profile.json` | `keep_min_score` |
| Email alert score (alert when above) | `config/profile.json` | `alert_score_above` (now 85) |
| Ignore postings older than (days) | `config/profile.json` | `max_posting_age_days` (now 30) |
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

## 8. Sources and what blocks automated access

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
For the blocked Vietnamese sites, turn on their own email job alerts for "SharePoint", "Microsoft 365" and "Technical Support"
in Ho Chi Minh City. TopCV alerts are read into the dashboard (section 6). For ITviec and TopDev, use **+ Save a job**.

---

## 9. Privacy

- The repository is public, so anyone with the link can see the job list and `config/profile.json`
  (your skills summary, **without** your name, phone, email or CV file).
- API keys and passwords you add as **secrets** are encrypted by GitHub and never shown publicly.
- Your marks, applications, notes, contacts and the name on your letters never leave your browser. (With a Gemini key, the letter text is written by Google, but your name is filled in on your device.)
- Gmail reply tracking reads only subject, sender and date. The message text is read only for job-alert emails from VietnamWorks and TopCV. The reply results are encrypted with your `TRACKER_KEY` passphrase
  before they're published, so visitors to the public site can't read them.

## 10. For the curious: how it works

`scraper/` (Python, no extra packages) collects → filters (location, salary, relevance) → scores → merges duplicates
→ keeps 30 days of history in `data/history.json` → writes `site/data/jobs.json` → GitHub Pages serves `site/`.
Tests: `python -m unittest tests.test_basic`.
