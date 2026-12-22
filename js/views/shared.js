// a playlist opened from a link someone sent

import { html } from "../core/dom.js";
import { plural } from "../core/format.js";
import { getSong } from "../data/catalogue.js";
import { readShared } from "../library/share-link.js";
import { mosaicArt } from "../ui/artwork.js";
import { trackList } from "../ui/track-list.js";
import { hero, playButton, emptyState, notFound, fullLength, ico } from "./parts.js";
import { waiting, failed } from "./apple.js";

export function renderShared(ctx, query) {
  const { name, ids: sent } = readShared(query);
  if (!sent.length) return notFound("playlist");
  const status = ctx.shared(sent);
  const ids = sent.filter(getSong);
  const ready = status === "ready";
  const gone = sent.length - ids.length;
  const meta = ready
    ? plural(ids.length, "song") + (ids.length ? " · " + fullLength(ids.map(getSong)) + " · 30-second previews" : "") + (gone ? " · " + plural(gone, "song") + " no longer on Apple Music" : "")
    : plural(sent.length, "song");
  const list = ids.length
    ? trackList({ id: "shared", ids, source: name, ctx: ctx.track })
    : emptyState({ title: "None of these songs could be found.", text: "They may have been taken off Apple Music since the link was made." });

  return {
    title: name,
    html: html`${hero({
        art: mosaicArt(ready ? ids : [], { size: 600 }),
        kicker: "Shared playlist",
        title: name,
        description: "Someone sent you this. Save it to keep your own copy in your Library.",
        meta,
        actions: ready && ids.length
          ? html`${playButton(ids, name)}
              <button class="btn" type="button" id="save-shared" data-action="save-shared" data-ids="${ids.join(",")}" data-name="${name}">${ico("plus")}<span>Save to Library</span></button>
              ${playButton(ids, name, { label: "Shuffle", shuffle: true, primary: false })}`
          : ""
      })}
      ${ready ? list : status === "error" ? failed : waiting}`
  };
}
