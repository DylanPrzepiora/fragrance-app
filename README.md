# Fragrances

An iPhone-friendly web app that learns which fragrances you like, then tells you what else is worth smelling. No accounts and no sponsored reviews.

**[Open the app](https://dylanprzepiora.github.io/fragrance-app/)**

| For you | A fragrance | My shelf | Search |
| --- | --- | --- | --- |
| ![Recommendations with a match percentage](docs/for-you.webp) | ![One fragrance with its match, rating buttons and notes](docs/fragrance.webp) | ![Rated fragrances split into owned and only smelled](docs/shelf.webp) | ![Browsing by scent type](docs/search.webp) |

_Screenshots use sample ratings._

## What it does

- **Matches your taste.** Rate three or more fragrances from "Hated it" to "Loved it" and it scores the rest, with the reasons.
- **Shows full notes** for about 6,500 fragrances, split into top, middle and base where the source lists them that way.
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
| `data/perfumes.json` | The fragrance list |
| `assets/` | Bottles and icons |
| `sw.js` | Offline support |
| `tools/update_perfumes.py` | Refreshes the fragrance list from 10ML |
| `tools/add_from_shops.js` | Finds missing fragrances in brands' own shops |
| `tools/render_bottles.py` | Renders the bottles in Blender |

## Growing the list

`tools/add_from_shops.js` reads the public catalogues of the brands in [`tools/shops.json`](tools/shops.json). It skips candles, sets and samples, leaves out shops whose robots.txt says no, and keeps only facts such as the name and notes.

It also leaves out renamed copies of fragrances already in the list, extra words about the bottle, and mixed boxes. The run summary names everything it left out this way.

It runs every Monday and puts anything new on a branch to review. To run it now, open Actions, choose Find new fragrances, then Run workflow. To cover another brand, add its shop to `tools/shops.json`.

## Credits

- Data: [10ML Fragrance Index](https://10ml.com/perfume-api), copied December 2026. About 470 entries 10ML lacks were added from brands, shops and reviews.
- The six bottle designs are original 3D renders. They don't show the real bottles.
- Fragrance and brand names belong to their owners. This project isn't connected to any of them.

## License

The code and bottle renders are under the [MIT License](LICENSE). The fragrance data in `data/perfumes.json` is not: it comes from the 10ML Fragrance Index and stays under [their terms](https://mcp.10ml.com/terms).
