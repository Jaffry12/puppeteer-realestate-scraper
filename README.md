# Puppeteer RealEstate Scraper API

This project is a lightweight API server built using Node.js, Express, and Puppeteer.  
It extracts property images, article content, and metadata (title, description, publish date, and JSON-LD) from real estate web pages such as those on [realestate.com.au](https://www.realestate.com.au).

---

## Overview

The API receives a URL as input and returns structured information about the page, including:

- Page title, description, canonical link, and publish time  
- Cleaned article text (free from ads or “modal window” content)  
- Filtered property images (excluding logos, icons, or placeholders)  
- Structured JSON-LD data (address, price, bedrooms, bathrooms, etc.)

---

## Features

- REST API endpoint: `/scrape?url=<encodedUrl>&maxImages=20`
- Automatically scrolls to reveal lazy-loaded images
- Removes unnecessary UI text such as “MORE:” or “This is a modal window”
- Filters out logos, thumbnails, SVGs, and very small images
- Parses structured data from JSON-LD for additional details
- CORS enabled for frontend integration
- Deployable to any Node.js host (Render, Railway, etc.)

---

## Requirements

- Node.js v18 or newer
- npm (Node Package Manager)

---

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/<your-username>/puppeteer-realestate-scraper.git
   cd puppeteer-realestate-scraper
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the server:
   ```bash
   npm start
   ```
   or
   ```bash
   node src/server.js
   ```

The server runs by default on:  
`http://localhost:3000`

---

## Example Usage

### API Endpoint

```
GET /scrape?url=<encoded-URL>&maxImages=<optional>
```

### Example Request

```bash
curl "http://localhost:3000/scrape?url=https%3A%2F%2Fwww.realestate.com.au%2Fnews%2Ftwin-tamarama-apartments-hit-the-market-in-100m-redevelopment%2F&maxImages=10"
```

### Health Check

To verify the API is working:
```
http://localhost:3000/health
```
Response:
```json
{ "ok": true }
```

---

## API Response Example

```json
{
  "url": "https://www.realestate.com.au/news/...",
  "page": {
    "title": "Twin Tamarama apartments hit the market in $100m redevelopment - realestate.com.au",
    "description": "Rare twin apartments have been released for sale...",
    "canonical": "https://www.realestate.com.au/news/twin-tamarama-apartments-hit-the-market-in-100m-redevelopment/",
    "publishedTime": "2025-10-23T00:20:00Z"
  },
  "images": [
    "https://www.realestate.com.au/news/wp-content/uploads/2025/10/example1.jpeg",
    "https://www.realestate.com.au/news/wp-content/uploads/2025/10/example2.jpeg"
  ],
  "article": {
    "headline": "Twin Tamarama apartments hit the market in $100m redevelopment",
    "paragraphs": [
      "Rare twin apartments have been released for sale in a $100m redevelopment...",
      "The project changed the building from the ground up with new balconies..."
    ]
  },
  "structured": {
    "type": "NewsArticle",
    "address": null,
    "price": null,
    "beds": null,
    "baths": null,
    "cars": null
  }
}
```

---

## Project Structure

```
puppeteer-realestate-scraper/
├── src/
│   └── server.js          # Main Express + Puppeteer API
├── package.json
├── package-lock.json
└── README.md
```

---

## Scripts

| Command | Description |
|----------|--------------|
| `npm start` | Start the API server |
| `npm install` | Install dependencies |

---

## Deployment

### Option 1: GitHub (recommended)

1. Initialize git:
   ```bash
   git init
   git add .
   git commit -m "Initial Puppeteer Scraper API"
   ```

2. Create a new GitHub repository (example: `puppeteer-realestate-scraper`).

3. Link and push:
   ```bash
   git branch -M main
   git remote add origin https://github.com/<your-username>/puppeteer-realestate-scraper.git
   git push -u origin main
   ```

4. Share your repository link as your final submission.

---

### Option 2: ZIP Submission

1. Delete the `node_modules` folder to reduce file size.
2. Compress your project folder (keep `src/`, `package.json`, and `README.md`).
3. Rename the archive to `puppeteer-realestate-scraper.zip`.
4. Upload or send as required.

---

### Option 3: Deploy to Render or Railway (optional)

1. Create an account on [render.com](https://render.com) or [railway.app](https://railway.app).
2. Create a new **Web Service** and connect your GitHub repository.
3. Set the start command:
   ```bash
   node src/server.js
   ```
4. Set the port to `3000` and deploy.

---

## Author

Developed by Muhammad  
Technical Task: API-based web scraping server using Puppeteer  
Tech Stack: Node.js, Express, Puppeteer Extra, Stealth Plugin

---

© 2025 Puppeteer RealEstate Scraper. For technical assessment use only.
