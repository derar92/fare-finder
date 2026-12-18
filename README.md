# Fare Finder

Cash or points? This site finds the cheaper way to fly.

## Files
- index.html: the website
- airports.json: 7,700+ airports
- netlify/functions/search.mjs: the server code that gets live prices
- netlify.toml: tells Netlify where things are

## Keys (set in Netlify, never in the code)
- DUFFEL_TOKEN: from duffel.com > Developers > Access tokens
- SEATS_AERO_KEY: from seats.aero > Settings > API (Pro plan)

Without keys, the site shows demo prices.

## Before you go public
- Seats.aero needs a written commercial deal for a public site: developers@seats.aero
- After your first live search, check one points price and its taxes on the airline's site.
