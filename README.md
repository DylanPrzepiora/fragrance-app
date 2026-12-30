# Fragrances

An iPhone-friendly web app that learns which fragrances you like, then tells you what else is worth smelling. No accounts and no sponsored reviews.

**[Open the app](https://dylanprzepiora.github.io/fragrance-app/)**

| For you | A fragrance | My shelf | Search |
| --- | --- | --- | --- |
| ![Recommendations with a match percentage](docs/for-you.webp) | ![One fragrance with its match, rating buttons and notes](docs/fragrance.webp) | ![Rated fragrances split into owned and only smelled](docs/shelf.webp) | ![Browsing by scent type](docs/search.webp) |

_Screenshots use sample ratings._

## What it does

- **Matches your taste.** Rate three or more fragrances from "Hated it" to "Loved it" and it scores the rest, with the reasons.
- **Shows full notes** for about 7,600 fragrances, split into top, middle and base where the source lists them that way.
- **Keeps your shelf,** with what you own apart from what you have only smelled.
- **Times how long a scent lasts** on your own skin.
- **Takes missing fragrances.** Paste the notes from any shop page and it sorts them into top, middle and base.
- **Holds a community rating** you type in, next to your personal match.
- **Works offline** once it has loaded.

## Put it on your phone

1. Open the [app link](https://dylanprzepiora.github.io/fragrance-app/) in Safari on your iPhone.
2. Tap Share, then Add to Home Screen. Leave Open as Web App on and tap Add.
3. Open it from the new icon before rating anything, because the icon keeps its own saved ratings.

## How matching works

It is a small [kernel ridge regression](https://en.wikipedia.org/wiki/Kernel_method) that runs in the browser, in [`js/taste.js`](js/taste.js).

1. Each note belongs to one or more of 22 scent types, such as citrus, woody or vanilla. The rules are in [`js/scents.js`](js/scents.js).
2. Two fragrances count as alike when they share scent types (75%) and exact notes (25%). Rare shared notes count more than common ones.
3. Your ratings, and tags like "Too sweet", push similar fragrances up or down. With little to go on, a guess stays near the middle and is marked as low confidence.

My taste checks the model against you: it hides each of your ratings in turn, guesses it from the others, and shows the average miss.

**What it can't tell you:** a match is about the style of a scent, not how well it is made. Two fragrances with the same notes can smell very different, so sample before you buy.

## Privacy

Ratings are stored only in your browser. Nothing is uploaded, so clearing the app's data deletes them. Use Copy my ratings in My taste as a backup.

The app contacts two other services: Google Fonts for the typeface, and 10ML when a search finds fewer than five results. 10ML then receives the words you searched for.

## Run it yourself

There is nothing to build.

```sh
npm start   # serves the app at http://localhost:8000 (needs Python 3)
npm test    # checks the data and the matching model (needs Node 22 or later)
```

| Path | What is there |
| --- | --- |
| `index.html`, `css/`, `js/app.js` | The screens |
| `js/scents.js`, `js/taste.js` | Scent types and the matching model |
| `js/store.js` | Where ratings are saved |
| `data/` | The fragrance lists. [Which is which](data/README.md) |
| `assets/` | Bottles and icons |
| `sw.js` | Offline support |
| `tools/update_perfumes.py` | Refreshes 10ML's list |
| `tools/add_from_shops.js` | Finds missing fragrances in brands' own shops |
| `tools/from_submission.js` | Checks and adds submitted fragrances |
| `tools/render_bottles.py` | Renders the bottles in Blender |

## The open list

[`data/open/`](data/open) is a free fragrance list that anyone can use, including in paid products. It comes as [JSON](data/open/fragrances.json) and as a [spreadsheet](data/open/fragrances.csv). Every entry links to the page its notes came from.

It is under the [Open Database License](data/open/LICENSE). Say where you got it, and if you publish an improved version of the list, share that under the same license.

**[Submit a fragrance](https://github.com/DylanPrzepiora/fragrance-app/issues/new?template=fragrance.yml).** It takes a free GitHub account and about two minutes. A bot checks it, then a person looks it over.

Maintainers: open the source link, compare the notes, then add the `approved` label. The entry is added and the submission closes by itself.

## Growing the list

`tools/add_from_shops.js` reads the public catalogues of the brands in [`tools/shops.json`](tools/shops.json). It skips candles, sets and samples, leaves out shops whose robots.txt says no, and keeps only facts such as the name and notes, with a link to the page. It adds a perfume we only had from 10ML too, so the open list has its own copy.

It only takes notes from an actual list on the page, never from the story text, and turns down lists that look broken. It also leaves out renamed copies of fragrances already in the list, extra words about the bottle, and mixed boxes. The run summary names everything it left out this way.

It runs every Monday and puts anything new on a branch to review. To run it now, open Actions, choose Find new fragrances, then Run workflow. To cover another brand, add its shop to `tools/shops.json`.

## Credits

- Data: [10ML Fragrance Index](https://10ml.com/perfume-api), copied December 2026. The rest were added from brands, shops and reviews.
- The six bottle designs are original 3D renders. They don't show the real bottles.
- Fragrance and brand names belong to their owners. This project isn't connected to any of them.

## License

| Part | License |
| --- | --- |
| Code and bottle renders | [MIT](LICENSE) |
| `data/open/` | [Open Database License 1.0](data/open/LICENSE). Its individual contents are under the [Database Contents License 1.0](https://opendatacommons.org/licenses/dbcl/1-0/) |
| `data/10ml.json` | Not ours to license. It belongs to 10ML, under [their terms](https://mcp.10ml.com/terms) |
| `data/unchecked.json` | Empty right now. Holds any entry that is still waiting for a source, and isn't licensed |
