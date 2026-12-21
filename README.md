# Wascer Client

A Google Tag Manager **server** client that receives the events of the Wascer
Tag and the webhooks of your platforms. It completes the event data your tags
need, keeps the visitor cookies and controls what the caller gets back.

Built by [Wascer](https://wascer.com) for the server containers we host, and free
for anyone to use.

## What the template does

1. Receives the Wascer Tag on `/data`, the Wascer platform webhooks on
   `/datacollect`, and any other path you list.
2. Turns JSON, form fields and query parameters into event data.
3. Fills in IP, user agent, language, page, order, product and customer keys
   when the request brings them under another name.
4. Identifies the visitor with the `_dcid` cookie and renews the cookie of the
   Wascer Tag from the server.
5. Accepts one event or a list of events in the same request.
6. Answers with JSON, a pixel, a redirect or an error message. Webhooks can get
   the answer before the tags run.

A request that cannot be read gets status 400 with the reason in the body, for
example `{"status":"error","reason":"invalid_body"}`. It is never answered as if
it had been processed.

## Installation

1. In your **server** container, open **Templates**, then **Client Templates**,
   then **New**.
2. Open the three dot menu and choose **Import**.
3. Pick `template.tpl` from this repository and save.
4. Create a client from the template and check the paths it should receive.

## Updating from Data Client Wascer

Import the new `template.tpl` over the template you already have. Your list of
paths is kept, and the client keeps receiving only the paths in it. Then open
the client and turn on what you want to use, because the new options start off
in a client that already existed.

- Requests on paths that are not in the list now reach the other clients of the
  container. Before, this client held every request.
- The answer is still JSON with `"status":"ok"`, now with the time and the id of
  the event.

## Fields

| Group | What it decides |
|---|---|
| Paths | Whether the client receives `/data` and `/datacollect`, and which other paths. |
| Events | Lists of events in one request, and an optional value for `source`. |
| Visitor and cookies | `_dcid`, the cookie of the Wascer Tag, and the copy of FPID the browser can read. |
| Response | Status, body, redirect, error message, and answering webhooks before the tags. |

## Event data

The original keys of the request are always kept. These are added when missing.

| Key | Also read from |
|---|---|
| `event_name` | `eventName`, `event`, `e_n` |
| `page_location`, `page_referrer`, `page_hostname` | `url`, `href`, `referrer`, `urlref`, `hostname` |
| `ip_override`, `user_agent`, `language` | `ip`, `userAgent`, then the request itself |
| `value`, `currency`, `item_*` | the `items` list |
| `user_data` | e-mail, phone, name and address sent at the top level |
| `client_id` | the `_dcid` cookie |
| `timestamp`, `unique_event_id` | created for each event |

## Requirements

A Google Tag Manager **server** container.
Templates published by Wascer are tested against the container images we host.

## Tests

```
node test/run.js
```

## Support

Open an issue in this repository, or reach the team at
[wascer.com](https://wascer.com). If you host your server container with Wascer,
support is included in your plan.

## License

Apache License 2.0. See [LICENSE](LICENSE).
