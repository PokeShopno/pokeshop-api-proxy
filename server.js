import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs/promises';

const app = express();
const PORT = process.env.PORT || 3000;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

app.use(cors({ origin: ALLOWED_ORIGIN === '*' ? true : ALLOWED_ORIGIN }));
app.use(express.json());

let cache = { products: [], updatedAt: 0 };
const CACHE_MS = 60 * 1000;

async function readJson(path) {
  const raw = await fs.readFile(new URL(path, import.meta.url), 'utf8');
  return JSON.parse(raw);
}

function normalizeProduct(item, shelfMap = {}) {
  // Denne mappes når du har eksakt 24Nettbutikk API-respons.
  const sku = item.sku || item.productNumber || item.product_number || item.id || '';
  return {
    id: item.id || sku || item.url,
    name: item.name || item.title || item.productName || 'Uten navn',
    sku,
    category: item.category || item.categoryName || item.type || '',
    price: item.price || item.price_inc_vat || item.priceInclVat || item.salesPrice || null,
    stock: item.stock ?? item.stockQuantity ?? item.inventory ?? item.quantity ?? 'Lager ukjent',
    location: item.location || shelfMap[sku] || '',
    image: item.image || item.imageUrl || item.mainImage || '',
    url: item.url || item.productUrl || ''
  };
}

async function fetchProductsFromApi() {
  if (process.env.USE_DEMO_DATA === 'true' || !process.env.API_BASE_URL || !process.env.API_KEY) {
    const demo = await readJson('./data/demo-products.json');
    return demo;
  }

  const url = `${process.env.API_BASE_URL.replace(/\/$/, '')}/products`;
  const res = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${process.env.API_KEY}`,
      'Accept': 'application/json'
    }
  });

  if (!res.ok) throw new Error(`24Nettbutikk API svarte ${res.status}`);
  const json = await res.json();
  const list = Array.isArray(json) ? json : (json.products || json.data || json.items || []);
  const shelfMap = await readJson('./data/shelf-locations.json').catch(() => ({}));
  return list.map(item => normalizeProduct(item, shelfMap));
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.get('/api/products', async (req, res) => {
  try {
    const now = Date.now();
    if (cache.products.length && now - cache.updatedAt < CACHE_MS) {
      return res.json({ products: cache.products, cached: true });
    }
    const products = await fetchProductsFromApi();
    cache = { products, updatedAt: now };
    res.json({ products, cached: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Kunne ikke hente produkter' });
  }
});

app.listen(PORT, () => console.log(`PokeShop API kjører på port ${PORT}`));
