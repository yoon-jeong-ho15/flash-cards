import { Parser } from 'htmlparser2';
import { mapSources } from '../core/imageSync';

export interface PreparedHTML { html: string; missing: number } // missing: pictures dropped for want of an original

/** Cuts the img tags with these sources and leaves the rest of the markup as it was. */
function dropImages(html: string, urls: Set<string>): PreparedHTML {
  const parts: string[] = [];
  let offset = 0;
  const parser = new Parser({
    onopentag(name, attributes) {
      if (name !== 'img' || !urls.has(attributes.src)) return;
      parts.push(html.slice(offset, parser.startIndex));
      offset = parser.endIndex + 1;
    },
  });
  parser.end(html);
  return { html: parts.join('') + html.slice(offset), missing: parts.length };
}

/**
 * The editor can only show data: pictures, so local ones are sent as data: and turned back on the way out.
 * isLocal: the address needs a file on this device. load: its data: URL, or null without an original.
 */
export function createEditorImages(isLocal: (url: string) => boolean, load: (url: string) => Promise<string | null>) {
  const sent = new Map<string, string>(); // data: URL -> original address
  const image = async (url: string) => {
    if (!isLocal(url)) return url;
    const data = await load(url);
    if (data !== null) sent.set(data, url);
    return data;
  };
  const fill = async (html: string, urls: string[]): Promise<PreparedHTML> => {
    const loaded = new Map(await Promise.all(urls.map(async url => [url, await image(url)] as const)));
    const gone = new Set(urls.filter(url => loaded.get(url) === null));
    const kept = dropImages(html, gone);
    return { html: mapSources(kept.html, url => loaded.get(url) ?? url), missing: kept.missing };
  };
  return {
    image,
    /** Answers at once, not with a promise, when there is nothing to read. */
    prepare(html: string): PreparedHTML | Promise<PreparedHTML> {
      const urls = new Set<string>();
      mapSources(html, url => { if (isLocal(url)) urls.add(url); return url; });
      return urls.size ? fill(html, [...urls]) : { html, missing: 0 };
    },
    canonical: (html: string) => mapSources(html, url => sent.get(url) ?? url),
  };
}
