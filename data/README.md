# Fragrance lists

The app reads all three files, but they come with different rights.

| File | What it is | Can you reuse it? |
| --- | --- | --- |
| `open/fragrances.json`, `open/fragrances.csv` | Entries we collected ourselves. Each one links to its source. | Yes, under the [Open Database License](open/LICENSE) |
| `10ml.json` | Data: [10ML Fragrance Index](https://10ml.com/perfume-api) | Only under [10ML's terms](https://mcp.10ml.com/terms). Our license doesn't cover it. |
| `unchecked.json` | Older entries with no source link recorded. They move to the open list once someone finds one. | Not yet |

## Fields in the open list

| Field | Meaning |
| --- | --- |
| `id` | Never changes, so it is safe to refer to |
| `name`, `brand` | As the brand writes them |
| `year` | When it came out |
| `strength` | EDP, EDT, EDC, Parfum, Extrait, Body Mist or Cologne |
| `for` | Who it is sold to: women, men or unisex |
| `type` | niche, designer, indie, celebrity or middle-eastern |
| `style` | Words for the overall scent |
| `top`, `middle`, `base` | Notes, where the source splits them |
| `notes` | Notes, where it does not |
| `source` | The page the notes came from |

Anything the source doesn't say is left out rather than guessed. In the spreadsheet, lists use semicolons.
