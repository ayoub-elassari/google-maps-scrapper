const cheerio = require("cheerio");
const puppeteerExtra = require("puppeteer-extra");
const stealthPlugin = require("puppeteer-extra-plugin-stealth");
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");

const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const LOG_FILE = path.join(__dirname, `scraper-${timestamp}.log`);
const LOG_FILE_BUS = path.join(
  __dirname,
  `scraper-businesses-${timestamp}.log`,
);
const FILE_PATH = `businesses-${timestamp}.xlsx`;

// Helper function for delays
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function searchGoogleMaps() {
  let browser = null;

  try {
    const start = Date.now();

    // Use stealth plugin to avoid detection
    puppeteerExtra.use(stealthPlugin());

    // Launch browser with proper configuration
    browser = await puppeteerExtra.launch({
      headless: false, // Keep false for debugging
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-web-security",
        "--disable-features=IsolateOrigins,site-per-process",
        "--window-size=1280,800",
        "--disable-dev-shm-usage",
        "--disable-accelerated-2d-canvas",
        "--disable-gpu",
      ],
      defaultViewport: null,
      ignoreHTTPSErrors: true,
    });

    const page = await browser.newPage();

    // Set a realistic user agent
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    );

    // Set language preference to get results in English but location-based
    await page.setExtraHTTPHeaders({
      "Accept-Language": "en-US,en;q=0.9",
    });

    // Enable request interception to avoid certain requests
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      // Block unnecessary resources to speed up loading
      const resourceType = request.resourceType();
      if (["image", "stylesheet", "font", "media"].includes(resourceType)) {
        request.abort();
      } else {
        request.continue();
      }
    });

    // Set timeout for all operations
    page.setDefaultTimeout(60000);

    // Configuration - CHANGE THESE VALUES
    const config = {
      query: "plumber", // What to search for
      location: "Toronto, Ontario, Canada", // Where to search
      radius: 50000, // Search radius in meters (50km)
    };

    console.log(
      `Navigating to Google Maps search for: ${config.query} in ${config.location}`,
    );

    try {
      // Encode the full search query with location
      const searchQuery = `${config.query} near ${config.location}`;
      const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(searchQuery)}`;

      console.log(`URL: ${searchUrl}`);

      // Navigate with a more lenient wait strategy
      const response = await page.goto(searchUrl, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      if (!response) {
        console.log("No response received, but continuing...");
      } else if (!response.ok()) {
        console.log(`Response status: ${response.status()}`);
      }

      console.log("Page loaded, waiting for content...");

      // Wait for results to load
      try {
        await Promise.race([
          page.waitForSelector('div[role="feed"]', { timeout: 15000 }),
          page.waitForSelector('div[role="main"]', { timeout: 15000 }),
          page.waitForSelector(".section-result", { timeout: 15000 }),
        ]);
        console.log("Page content detected");
      } catch (waitError) {
        console.log("Timeout waiting for specific elements");
      }

      // Wait a bit for dynamic content
      await delay(5000);

      // Take a screenshot to see what loaded
      try {
        await page.screenshot({ path: `initial-load-${timestamp}.png` });
        console.log("Screenshot saved");
      } catch (screenshotError) {
        console.log("Could not take screenshot:", screenshotError.message);
      }

      // Check if we need to change location
      const locationButton = await page
        .$('button[aria-label*="Your location"]')
        .catch(() => null);
      if (locationButton) {
        console.log("Location button found, clicking to set location...");
        await locationButton.click();
        await delay(2000);

        // Look for location search input
        const locationInput = await page
          .$('input[placeholder*="Search"], input[aria-label*="location"]')
          .catch(() => null);
        if (locationInput) {
          await locationInput.click({ clickCount: 3 });
          await locationInput.type(config.location);
          await page.keyboard.press("Enter");
          console.log(`Location set to: ${config.location}`);
          await delay(5000);
        }
      }
    } catch (error) {
      console.log("Error during navigation:", error.message);

      // Try alternative URL format with location in parameters
      console.log("Trying alternative URL format...");
      try {
        // Alternative: Use coordinates for Toronto (you can change these)
        // Toronto coordinates: 43.6532° N, 79.3832° W
        const lat = 43.6532;
        const lng = -79.3832;
        const alternativeUrl = `https://www.google.com/maps/search/${encodeURIComponent(config.query)}/@${lat},${lng},12z`;

        await page.goto(alternativeUrl, {
          waitUntil: "domcontentloaded",
          timeout: 30000,
        });
        console.log("Alternative URL loaded");
        await delay(5000);
      } catch (altError) {
        console.log("Alternative URL also failed:", altError.message);

        // Take a screenshot of the error state
        try {
          await page.screenshot({ path: `error-${timestamp}.png` });
          console.log("Error screenshot saved");
        } catch (e) {
          console.log("Could not take error screenshot");
        }

        throw error;
      }
    }

    // Check if we're on the right page
    const currentUrl = page.url();
    console.log(`Current URL: ${currentUrl}`);

    if (!currentUrl.includes("google.com/maps")) {
      console.log("Not on Google Maps page");
      await browser.close();
      return [];
    }

    // Look for results feed
    console.log("Looking for results...");

    const feedExists = await page.$('div[role="feed"]').catch(() => null);
    if (!feedExists) {
      console.log(
        "No results feed found. The page might be showing something else.",
      );

      // Check if there's a search box and perform search
      const searchBox = await page
        .$('input[name="q"], #searchbox input')
        .catch(() => null);
      if (searchBox) {
        console.log("Search box found. Performing search...");
        await searchBox.click({ clickCount: 3 });
        await searchBox.type(`${config.query} near ${config.location}`);
        await page.keyboard.press("Enter");
        console.log("Search submitted");
        await delay(5000);
      }
    }

    // Improved auto-scroll function with better logic
    async function autoScroll(page) {
      console.log("Starting auto-scroll to load more results...");

      await page.evaluate(async (maxScrolls) => {
        const wrapper = document.querySelector('div[role="feed"]');

        const scrollElement = wrapper || document.documentElement;
        const distance = 600;
        let previousHeight = 0;
        let sameHeightCount = 0;

        for (let i = 0; i < maxScrolls; i++) {
          const currentHeight = scrollElement.scrollHeight;
          scrollElement.scrollBy(0, distance);

          // Wait for potential new content
          await new Promise((r) => setTimeout(r, 2000));

          const newHeight = scrollElement.scrollHeight;

          if (newHeight === previousHeight) {
            sameHeightCount++;
            if (sameHeightCount >= 3) {
              console.log("No more content loading");
              break;
            }
          } else {
            sameHeightCount = 0;
          }

          previousHeight = newHeight;
        }
      }, 10); // Try to scroll 10 times
    }

    // Perform auto-scroll
    await autoScroll(page);

    // Wait for any lazy-loaded content
    await delay(3000);

    // Get the page content
    const html = await page.content();

    // Close the browser
    await browser.close();
    console.log("Browser closed");

    // Parse with Cheerio
    const $ = cheerio.load(html);

    // Find all business cards
    const businessCards = [];

    // Multiple methods to find business cards
    $('a[href*="/maps/place/"]').each((i, el) => {
      const parent = $(el).closest(
        'div[role="article"], div.Nv2PK, div.section-result, [jsaction*="placeCard"]',
      );
      if (parent.length) {
        const parentId =
          parent.attr("data-index") || parent.attr("data-result-index") || i;
        if (
          !businessCards.some((card) => card.attr("data-index") === parentId)
        ) {
          businessCards.push(parent);
        }
      }
    });

    // If no cards found via links, try direct selectors
    if (businessCards.length === 0) {
      $(
        'div[role="feed"] > div, div[role="article"], div.Nv2PK, div.section-result',
      ).each((i, el) => {
        const card = $(el);
        if (card.children().length > 2) {
          businessCards.push(card);
        }
      });
    }

    console.log(`Found ${businessCards.length} potential business cards`);

    const businesses = [];

    businessCards.forEach((card, index) => {
      try {
        // Extract Google Maps URL
        const googleUrl =
          card.find('a[href*="/maps/place/"]').first().attr("href") || null;

        // Store name
        const storeName =
          card
            .find('.qBF1Pd, .fontHeadlineSmall, [role="heading"], h3')
            .first()
            .text()
            .trim() || null;

        // Only process if we have a store name
        if (!storeName) return;

        // Rating
        let stars = null;
        let numberOfReviews = null;

        const ratingElement = card
          .find('[role="img"][aria-label*="star"]')
          .first();
        const ratingLabel = ratingElement.attr("aria-label");

        if (ratingLabel) {
          const starMatch = ratingLabel.match(/([\d.,]+)\s*star/);
          stars = starMatch ? parseFloat(starMatch[1].replace(",", ".")) : null;

          const reviewMatch = ratingLabel.match(/(\d+)\s*Reviews?/i);
          numberOfReviews = reviewMatch ? parseInt(reviewMatch[1]) : null;
        }

        // Category
        const category =
          card
            .find(".W4Efsd span span, .fontBodyMedium span")
            .first()
            .text()
            .trim() || null;

        // Address - improved detection with location filtering
        let address = null;
        card
          .find('.W4Efsd span, .fontBodyMedium span, [class*="address"]')
          .each((i, el) => {
            const text = $(el).text().trim();
            if (
              text &&
              /\d/.test(text) &&
              /[a-zA-Z]/.test(text) &&
              text.length > 5 &&
              !text.includes("·") // Skip category indicators
            ) {
              address = text;
              return false;
            }
          });

        // Phone
        const phone =
          card.find(".UsdlK").text().trim() ||
          card.find('[data-item-id*="phone"]').text().trim() ||
          null;

        // Website
        const website =
          card
            .find(
              'a[data-value="Website"], a[aria-label*="website"], a[href^="http"]:not([href*="google.com"])',
            )
            .attr("href") || null;

        // Check if the address contains the target location
        const isInTargetLocation = address
          ? address
              .toLowerCase()
              .includes(
                config.location.toLowerCase().split(",")[0].toLowerCase(),
              )
          : false;

        businesses.push({
          placeId: googleUrl?.match(/ChI[^/?]+/)?.[0] || null,
          storeName,
          category,
          address,
          phone,
          stars,
          numberOfReviews,
          googleUrl: googleUrl
            ? googleUrl.startsWith("http")
              ? googleUrl
              : `https://www.google.com${googleUrl}`
            : null,
          bizWebsite: website,
          location: config.location,
          isInTargetLocation,
          scrapedAt: new Date().toISOString(),
        });
      } catch (err) {
        console.log(`Error parsing business card ${index}:`, err.message);
      }
    });

    const end = Date.now();
    console.log(
      `Scraping completed in ${Math.floor((end - start) / 1000)} seconds`,
    );
    console.log(`Extracted ${businesses.length} businesses`);

    // Filter to show location info
    const inLocation = businesses.filter((b) => b.isInTargetLocation);
    console.log(`${inLocation.length} businesses found in ${config.location}`);

    return businesses;
  } catch (error) {
    console.log("Error in searchGoogleMaps:", error.message);
    if (browser) {
      await browser.close();
    }
    return [];
  }
}

// Execute the scraping
searchGoogleMaps()
  .then((businesses) => {
    if (!businesses || businesses.length === 0) {
      console.log("No businesses found");
      return;
    }

    // Log to file
    fs.appendFileSync(
      LOG_FILE_BUS,
      JSON.stringify(businesses, null, 2) + "\n",
      "utf8",
    );

    // Create Excel file
    const worksheet = XLSX.utils.json_to_sheet(businesses);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Businesses");
    XLSX.writeFile(workbook, FILE_PATH);

    console.log("✅ Excel file saved:", FILE_PATH);
    console.log(`✅ Log file saved: ${LOG_FILE_BUS}`);

    // Display results with location info
    console.log("\nResults by location:");
    const byLocation = {};
    businesses.forEach((b) => {
      const loc = b.location || "Unknown";
      if (!byLocation[loc]) byLocation[loc] = [];
      byLocation[loc].push(b);
    });

    Object.keys(byLocation).forEach((loc) => {
      console.log(`\n${loc}: ${byLocation[loc].length} businesses`);
      byLocation[loc].slice(0, 5).forEach((b, i) => {
        console.log(
          `  ${i + 1}. ${b.storeName} - ${b.address || "No address"} - ${b.stars ? b.stars + "⭐" : "No rating"}`,
        );
      });
    });
  })
  .catch((err) => {
    console.error("Error:", err);
  });
