const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({
    headless: false, // set true later
  });

  const page = await browser.newPage();

  // Open Google Maps
  //   await page.goto("https://www.google.com/maps", {
  //     waitUntil: "networkidle",
  //   });
  await page.goto("https://www.google.com/maps", {
    waitUntil: "domcontentloaded",
  });

  // Accept cookies if needed
  try {
    await page.click('button:has-text("Accept all")', { timeout: 5000 });
  } catch {}

  // Search for businesses
  await page.fill("input#searchboxinput", "restaurant Berlin");
  await page.keyboard.press("Enter");

  // Wait for results panel
  await page.waitForSelector('div[role="feed"]', { timeout: 15000 });

  // Scroll results to load more places
  const feed = await page.$('div[role="feed"]');
  for (let i = 0; i < 5; i++) {
    await feed.evaluate((el) => el.scrollBy(0, 1000));
    await page.waitForTimeout(2000);
  }

  // Extract business cards
  const places = await page.$$eval('div[role="article"]', (cards) =>
    cards.map((card) => {
      const name = card.querySelector("div.qBF1Pd")?.innerText;
      const address = card.querySelector(
        "div.W4Efsd span:last-child"
      )?.innerText;
      return { name, address };
    })
  );

  console.log(places);

  await browser.close();
})();
