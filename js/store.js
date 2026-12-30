/* Where ratings are kept: this browser only */
const KEY = 'fragrance-shelf-v1';

export async function loadAll() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

/* id and value are what changed, all is everything after the change */
export async function save(id, value, all) {
  localStorage.setItem(KEY, JSON.stringify(all));
}
