/*import * as cheerio from "cheerio";
import puppeteerExtra from "puppeteer-extra";
import stealthPlugin from "puppeteer-extra-plugin-stealth";
import chromium from "@sparticuz/chromium";*/
const cheerio = require("cheerio");
const puppeteerExtra = require("puppeteer-extra");
const stealthPlugin = require("puppeteer-extra-plugin-stealth");
const chromium = require("@sparticuz/chromium");
const fs = require("fs");
const path = require("path");

const XLSX = require("xlsx");

const timestamp = new Date().toISOString().replace(/[:.]/g, "-"); // safe for filenames
const LOG_FILE = path.join(__dirname, `scraper-${timestamp}.log`);
const LOG_FILE_BUS = path.join(
  __dirname,
  `scraper-businesses-${timestamp}.log`,
);
const FILE_PATH = "businesses-" + timestamp + "-.xlsx";

async function searchGoogleMaps() {
  try {
    const start = Date.now();

    puppeteerExtra.use(stealthPlugin());

    const browser = await puppeteerExtra.launch({
      headless: false,
      // headless: "new",
      // devtools: true,
      executablePath: "", // your path here
    });

    // const browser = await puppeteerExtra.launch({
    //   args: chromium.args,
    //   defaultViewport: chromium.defaultViewport,
    //   executablePath: await chromium.executablePath(),
    //   headless: "new",
    //   ignoreHTTPSErrors: true,
    // });

    const page = await browser.newPage();

    const query = "plumber";
    console.log("going to tha page");
    try {
      await page.goto(
        //`https://www.google.com/maps/search/${query.split(" ").join("+")}`,
        "https://www.google.com/maps/search/restaurant/@43.7156013,-80.0025652,10z/data=!3m1!4b1?authuser=0&entry=ttu&g_ep=EgoyMDI2MDExOS4wIKXMDSoASAFQAw%3D%3D",
        //"https://www.google.com/maps/search/plumber/@43.7275909,-79.9807477,9z/data=!3m1!4b1?authuser=0&entry=ttu&g_ep=EgoyMDI2MDIxOC4wIKXMDSoASAFQAw%3D%3D",
      );
      console.log("openning tha page");
      await page.waitForSelector('div[role="feed"]', { timeout: 15000 });
      console.log("Results feed loaded");
    } catch (error) {
      console.log("error going to page");
    }

    async function autoScroll(page) {
      console.log("auto scrool");
      await page.evaluate(async () => {
        const wrapper = document.querySelector('div[role="feed"]');

        await new Promise((resolve, reject) => {
          var totalHeight = 0;
          var distance = 1000;
          var scrollDelay = 3000;

          var timer = setInterval(async () => {
            var scrollHeightBefore = wrapper.scrollHeight;
            wrapper.scrollBy(0, distance);
            totalHeight += distance;

            if (totalHeight >= scrollHeightBefore) {
              totalHeight = 0;
              await new Promise((resolve) => setTimeout(resolve, scrollDelay));

              // Calculate scrollHeight after waiting
              var scrollHeightAfter = wrapper.scrollHeight;

              if (scrollHeightAfter > scrollHeightBefore) {
                // More content loaded, keep scrolling
                return;
              } else {
                // No more content loaded, stop scrolling
                clearInterval(timer);
                resolve();
              }
            }
          }, 200);
        });
      });
    }

    await autoScroll(page);

    const html = await page.content();
    const pages = await browser.pages();
    await Promise.all(pages.map((page) => page.close()));

    await browser.close();
    console.log("browser closed");

    // get all a tag parent where a tag href includes /maps/place/
    const $ = cheerio.load(html);
    const aTags = $("a");
    const parents = [];
    aTags.each((i, el) => {
      const href = $(el).attr("href");
      if (!href) {
        return;
      }
      if (href.includes("/maps/place/")) {
        parents.push($(el).parent());
        // console.log("INSIDETHE LOOP");
        //console.log(el);
        //const looplogLine = `[${new Date().toISOString()}] parents: ${parents.length}\n`;
        //fs.appendFileSync(LOG_FILE, "INSIDETHE LOOP", "utf8");
        //fs.appendFileSync(LOG_FILE, el, "utf8");
      }
    });

    console.log("parents", parents.length);
    const logLine = `[${new Date().toISOString()}] parents: ${parents.length}\n`;
    const logLineData = `${parents}\n`;

    fs.appendFileSync(LOG_FILE, logLine, "utf8");
    fs.appendFileSync(LOG_FILE, logLineData, "utf8");
    //console.log(logLine.trim());

    const buisnesses = [];

    /*parents.forEach((parent) => {
      const url = parent.find("a").attr("href");
      // get a tag where data-value="Website"
      const website = parent.find('a[data-value="Website"]').attr("href");
      // find a div that includes the class fontHeadlineSmall
      const storeName = parent.find("div.fontHeadlineSmall").text();
      // find span that includes class fontBodyMedium
      const ratingText = parent
        .find("span.fontBodyMedium > span")
        .attr("aria-label");

      // get the first div that includes the class fontBodyMedium
      const bodyDiv = parent.find("div.fontBodyMedium").first();
      const children = bodyDiv.children();
      const lastChild = children.last();
      const firstOfLast = lastChild.children().first();
      const lastOfLast = lastChild.children().last();

      buisnesses.push({
        placeId: `ChI${url?.split("?")?.[0]?.split("ChI")?.[1]}`,
        address: firstOfLast?.text()?.split("·")?.[1]?.trim(),
        category: firstOfLast?.text()?.split("·")?.[0]?.trim(),
        phone: lastOfLast?.text()?.split("·")?.[1]?.trim(),
        googleUrl: url,
        bizWebsite: website,
        storeName,
        ratingText,
        stars: ratingText?.split("stars")?.[0]?.trim()
          ? Number(ratingText?.split("stars")?.[0]?.trim())
          : null,
        numberOfReviews: ratingText
          ?.split("stars")?.[1]
          ?.replace("Reviews", "")
          ?.trim()
          ? Number(
              ratingText?.split("stars")?.[1]?.replace("Reviews", "")?.trim(),
            )
          : null,
      });
    });*/

    /*parents.forEach((parent) => {
      const googleUrl = parent.find("a.hfpxzc").attr("href");

      const storeName = parent.find(".fontHeadlineSmall").text().trim();

      const ratingLabel = parent
        .find('[role="img"][aria-label]')
        .attr("aria-label");
      const stars = ratingLabel
        ? Number(ratingLabel.replace(",", ".").match(/[\d.]+/)?.[0])
        : null;

      const category = parent.find(".W4Efsd span span").first().text().trim();

      const address = parent
        .find(".W4Efsd span")
        .filter((i, el) => /\d/.test($(el).text()))
        .first()
        .text()
        .trim();

      const phone = parent.find(".UsdlK").text().trim() || null;

      const website =
        parent
          .find('a[href^="http"]:not([href*="google.com/maps"])')
          .attr("href") || null;

      buisnesses.push({
        storeName,
        category,
        address,
        phone,
        stars,
        googleUrl,
        bizWebsite: website,
      });
    });*/

    parents.forEach((parent) => {
      const googleUrl = parent.find("a.hfpxzc").attr("href") || null;

      const storeName = parent.find(".qBF1Pd").text().trim();

      // ⭐ Rating
      const ratingLabel = parent
        .find('[role="img"][aria-label]')
        .attr("aria-label");

      const stars = ratingLabel
        ? Number(ratingLabel.replace(",", ".").match(/[\d.]+/)?.[0])
        : null;

      // 🏷 Category
      const category =
        parent.find(".W4Efsd span span").first().text().trim() || null;

      // 📍 Address (last meaningful text before phone)
      /*const address =
        parent
          .find(".W4Efsd span")
          .map((_, el) => $(el).text().trim())
          .get()
          .find((txt) => /\d/.test(txt) && txt.length > 6) || null;*/
      const address =
        parent
          .find(".W4Efsd span")
          .map((i, el) => $(el).text().trim())
          .get()
          .find(
            (text) =>
              /\d/.test(text) && // has numbers
              /[a-zA-Z]/.test(text) && // has letters
              !text.includes("(") && // not rating
              !text.includes(")") &&
              !text.startsWith("·"), // not separator
          ) || null;

      // 📞 Phone
      const phone = parent.find(".UsdlK").text().trim() || null;

      // 🌐 Website (ONLY real business websites)
      const website =
        parent.find('a[aria-label^="Visiter le site Web"]').attr("href") ||
        null;

      // 🟢 Open / closed status
      const statusText =
        parent.find('span[style*="color"]').parent().text().trim() || null;

      // ♿ Accessibility
      const accessible =
        parent.find('span[aria-label*="accessible"]').length > 0;

      buisnesses.push({
        storeName,
        category,
        address,
        phone,
        stars,
        status: statusText,
        accessible,
        googleUrl,
        bizWebsite: website,
        scrapedAt: new Date().toISOString(),
      });
    });

    const end = Date.now();

    console.log(`time in seconds ${Math.floor((end - start) / 1000)}`);

    return buisnesses;
  } catch (error) {
    console.log("error at googleMaps", error.message);
  }
}

searchGoogleMaps()
  .then((businesses) => {
    //console.log("Results:", businesses);
    fs.appendFileSync(
      LOG_FILE_BUS,
      JSON.stringify(businesses, null, 2) + "\n",
      "utf8",
    );
    const worksheet = XLSX.utils.json_to_sheet(businesses);

    // Create workbook
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Businesses");

    // Write file
    XLSX.writeFile(workbook, FILE_PATH);

    console.log("✅ Excel file saved:", FILE_PATH);
  })
  .catch((err) => {
    console.error("Error:", err);
  });
