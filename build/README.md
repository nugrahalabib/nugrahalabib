# How the profile pictures are made

Every image in the profile README is an SVG drawn by these scripts from the content of
[nugrahalabib.com](https://nugrahalabib.com): the same hero, 3D mascot, numbers, logo wall,
journey and contact. Each picture comes in a light and a dark version, and GitHub shows the one
that matches the reader's theme.

- `content.mjs` holds every word, number and link.
- `components/` draws each section (hero, about, logo wall, work cards, journey, contact).
- `lib/svg.mjs` holds the palette: white and `#f5f5f7` on light GitHub, lit graphite on dark GitHub,
  with `#ce3330` as the accent, as on the website.
- Fonts are Inter and JetBrains Mono (SIL Open Font License), subset to the glyphs each picture uses
  and embedded, so the text renders the same everywhere.
- Motion is CSS and SMIL inside the SVG (the typing role line, the mascot changing costume, the
  numbers counting up, the journey bars drawing in) and stops for readers who prefer reduced motion.

Build:

```sh
pip install fonttools brotli
FONT_PYTHON=python node build/build.mjs   # writes assets/*-dark.svg and *-light.svg
node build/readme.mjs                     # writes README.md
```

## Live numbers

Four pictures show data rather than words, and `.github/workflows/update-profile.yml` redraws
them four times a day:

- `heatmap`: the last 26 weeks of contributions, from the public contribution calendar.
- `activity`: yearly totals, private share, pull requests and contributions per month.
- `stack`: every language GitHub detects in my repositories and the tools found in their package
  files (`package.json`, `composer.json`, `requirements.txt`, `pyproject.toml`, `Cargo.toml`,
  `go.mod`, Docker and workflow files). Only names listed in `stack-catalog.mjs` are shown, with the
  number of repositories that use each one.
- the star count on the Presentation Skills card.

`activity-data.mjs` and `stack-data.mjs` write the numbers to `activity-data.json` and
`stack-data.json`. Public data is read with the workflow's own token. Private repositories and
pull requests are read only with the optional `PROFILE_TOKEN` secret, a read-only token of the
owner; without it the last private totals are kept as they are. The JSON files hold totals only,
never the names of private repositories.

```sh
node build/activity-data.mjs   # uses GH_TOKEN / PROFILE_TOKEN, or the gh login when run locally
node build/stack-data.mjs
```
