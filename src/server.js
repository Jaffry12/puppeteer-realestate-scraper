// src/server.js
import express from "express";
import cors from "cors";
import puppeteerExtra from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import puppeteer from "puppeteer"; // puppeteer-extra uses this under the hood

puppeteerExtra.use(StealthPlugin());

const app = express();
app.use(cors()); // allow calling from a frontend

const PORT = process.env.PORT || 3000;

const LAUNCH_OPTS = {
  headless: "new",
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--no-zygote"
  ]
};

// --------------------------- helpers -----------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isValidUrl(u) {
  try { const x = new URL(u); return ["http:", "https:"].includes(x.protocol); }
  catch { return false; }
}

async function autoScroll(page) {
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      let total = 0, step = 600;
      const timer = setInterval(() => {
        window.scrollBy(0, step);
        total += step;
        if (total >= document.body.scrollHeight - window.innerHeight) {
          clearInterval(timer); resolve();
        }
      }, 200);
    });
  });
}

function bestFromSrcset(srcset) {
  if (!srcset) return null;
  const parts = srcset.split(",").map(s => s.trim());
  const last = parts[parts.length - 1];
  return last?.split(" ")[0] || null;
}
// -----------------------------------------------------------------------------


async function extract(page, url) {
  const pageData = await page.evaluate(() => {
    const get = (sel, attr = "content") =>
      document.querySelector(sel)?.getAttribute(attr) || null;
    const text = (sel) => document.querySelector(sel)?.textContent?.trim() || null;

    // JSON-LD blocks
    const ld = Array.from(
      document.querySelectorAll('script[type="application/ld+json"]')
    ).map(s => s.textContent).filter(Boolean);

    // Collect images (with natural sizes)
    const imgs = Array.from(document.images || []).map(img => ({
      src: img.getAttribute("src"),
      srcset: img.getAttribute("srcset"),
      alt: img.getAttribute("alt") || null,
      naturalWidth: img.naturalWidth || 0,
      naturalHeight: img.naturalHeight || 0
    }));

    // Article content
    const articleEl =
      document.querySelector("article") ||
      document.querySelector('[itemtype*="Article"]');

    const paragraphs = (articleEl
      ? Array.from(articleEl.querySelectorAll("p"))
      : Array.from(document.querySelectorAll("main p"))
    )
      .map(p => p.textContent?.trim())
      .filter(Boolean)
      .slice(0, 25);

    // Published time (primary)
    const published =
      get('meta[property="article:published_time"]') ||
      document.querySelector("time[datetime]")?.getAttribute("datetime") ||
      null;

    return {
      title: document.title || null,
      description:
        get('meta[name="description"]') || get('meta[property="og:description"]'),
      ogTitle: get('meta[property="og:title"]'),
      ogImage: get('meta[property="og:image"]'),
      canonical: get('link[rel="canonical"]', "href"),
      ld,
      imgs,
      article: {
        headline: text("h1") || text('meta[property="og:title"]'),
        paragraphs
      },
      published
    };
  });

  // --- Clean article paragraphs (remove modal/MORE/timestamps/short junk) -----
  const junkStarts = [
    /^this is a modal window/i,
    /^beginning of dialog window/i,
    /^end of dialog window/i,
    /^more:/i
  ];
  const junkExact = [
    /^this modal can be closed/i,
    /^\d+\s+(minute|minutes|hour|hours|day|days)\s+ago$/i
  ];
  function isJunkLine(p) {
    const s = (p || "").trim();
    if (!s) return true;
    if (junkStarts.some(rx => rx.test(s))) return true;
    if (junkExact.some(rx => rx.test(s))) return true;
    // very short, non-sentence fragments (often captions/UI debris)
    if (s.length < 25 && !/[.!?]$/.test(s)) return true;
    return false;
  }
  if (pageData?.article?.paragraphs) {
    const seenP = new Set();
    pageData.article.paragraphs = pageData.article.paragraphs
      .map(p => (p || "").replace(/\s+/g, " ").trim())
      .filter(p => p && !isJunkLine(p))
      .filter(p => (seenP.has(p) ? false : (seenP.add(p), true)));
  }

  const base = new URL(url);
  const toAbs = (u) => {
    try { return new URL(u, base.origin).href; } catch { return null; }
  };

  // Build image candidates: absolutize, drop svgs/logos/placeholders/tiny
  const seen = new Set();
  const candidates = [];

  for (const i of pageData.imgs) {
    const pick = bestFromSrcset(i.srcset) || i.src;
    const abs = toAbs(pick);
    if (!abs) continue;

    const lower = abs.toLowerCase();

    // drop logos/icons/placeholders
    if (lower.endsWith(".svg")) continue;
    if (lower.includes("logo") || lower.includes("icon") || lower.includes("placeholder")) continue;

    // drop video thumbnails and small rendition URLs
    if (lower.includes("video.news-lifestyle.realestate.com.au/image/v1/static/")) continue;
    if (/\/(160x90|320x180|480x270|640x360)(\/|$)/.test(lower)) continue;

    // size-based tiny filter (only when we know intrinsic sizes)
    if (i.naturalWidth && i.naturalHeight &&
        (i.naturalWidth < 300 || i.naturalHeight < 200)) continue;

    if (!seen.has(abs)) {
      seen.add(abs);
      const area = (i.naturalWidth || 0) * (i.naturalHeight || 0);
      candidates.push({ url: abs, area, w: i.naturalWidth, h: i.naturalHeight });
    }
  }

  // Sort biggest first
  candidates.sort((a, b) => (b.area - a.area) || (b.url.length - a.url.length));
  const images = candidates.map(c => c.url).slice(0, 20);

  // --- Parse JSON-LD for extra details (incl. publish date fallback) ----------
  let structured = { type:null, address:null, price:null, beds:null, baths:null, cars:null, extras:{} };
  try {
    const blocks = [];
    for (const raw of pageData.ld) {
      try {
        const obj = JSON.parse(raw);
        Array.isArray(obj) ? blocks.push(...obj) : blocks.push(obj);
      } catch {}
    }
    const flat = (o) =>
      Array.isArray(o) ? o.flatMap(flat) :
      (o && typeof o === "object") ? [o, ...Object.values(o).flatMap(flat)] : [];
    const all = blocks.flatMap(flat).filter(Boolean);
    const withType = all.filter(o => o && (o["@type"] || o.type));

    const pick = withType.find(o =>
      /RealEstateListing|Residence|Apartment|House|Offer|NewsArticle|Article/i
        .test(String(o["@type"] || o.type))
    ) || withType[0];

    if (pick) {
      structured.type = pick["@type"] || pick.type || null;

      const addr = pick.address || pick.location?.address;
      if (typeof addr === "string") structured.address = addr;
      else if (addr && typeof addr === "object") {
        structured.address = [
          "streetAddress","addressLocality","addressRegion","postalCode","addressCountry"
        ].map(k => addr[k]).filter(Boolean).join(", ") || null;
      }

      const offer = pick.offers || pick.offer;
      structured.price = (offer?.priceSpecification?.price ?? offer?.price ?? pick.price) ?? null;
      structured.beds  = Number(pick.numberOfBedrooms || pick.bedrooms) || null;
      structured.baths = Number(pick.numberOfBathroomsTotal || pick.bathrooms) || null;
      structured.cars  = Number(pick.numberOfRooms || pick.parking || pick.garages) || null;
      structured.extras = pick;
    }
  } catch {}

  // Published time fallback from JSON-LD if meta missing
  let publishedTime = pageData.published;
  try {
    if (!publishedTime && structured?.extras) {
      const ld = structured.extras;
      publishedTime = ld.datePublished || ld.dateModified || null;
    }
  } catch {}

  return {
    page: {
      title: pageData.title || pageData.ogTitle,
      description: pageData.description,
      canonical: pageData.canonical,
      publishedTime
    },
    images,
    article: pageData.article,
    structured,
    raw: { ogImage: pageData.ogImage }
  };
}


// --------------------------------- Routes ------------------------------------
app.get("/health", (_req, res) => res.json({ ok: true }));

app.get("/scrape", async (req, res) => {
  const target = req.query.url;
  if (!isValidUrl(target)) {
    return res.status(400).json({ error: "Provide a valid ?url=https://..." });
  }

  // Optional: limit number of images returned
  const maxImages = Math.max(1, Math.min(50, Number(req.query.maxImages) || 20));

  let browser;
  try {
    browser = await puppeteerExtra.launch(LAUNCH_OPTS);
    const page = await browser.newPage();

    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36"
    );
    await page.setViewport({ width: 1366, height: 768 });
    await page.setDefaultTimeout(30000);

    await page.goto(target, { waitUntil: "domcontentloaded" });

    // Version-safe waiting (no waitForTimeout / waitForNetworkIdle)
    await sleep(800);       // let initial content render
    await autoScroll(page); // trigger lazy-loaded images
    await sleep(1200);      // small settle period

    const data = await extract(page, target);

    // Apply maxImages limit, if applicable
    if (Array.isArray(data.images)) {
      data.images = data.images.slice(0, maxImages);
    }

    res.json({ url: target, ...data });
  } catch (e) {
    res.status(500).json({
      error: "Scrape failed",
      url: target,
      detail: String(e?.message || e)
    });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
});

app.get("/", (_req, res) =>
  res.send("OK. Try /scrape?url=https%3A%2F%2Fexample.com")
);

app.listen(PORT, () => console.log(`Server on http://localhost:${PORT}`));
