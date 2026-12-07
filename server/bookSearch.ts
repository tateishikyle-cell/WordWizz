export interface WebBookLookupResult {
  resolvedTitle: string;
  author: string;
  publishedYear: string;
  subjects: string[];
  contextText: string;
  sourceName: string;
}

interface GoogleBooksResponse {
  items?: Array<{
    volumeInfo?: {
      title?: string;
      subtitle?: string;
      authors?: string[];
      publishedDate?: string;
      categories?: string[];
      description?: string;
    };
  }>;
}

interface OpenLibrarySearchResponse {
  docs?: Array<{
    key?: string;
    title?: string;
    author_name?: string[];
    first_publish_year?: number;
    subject?: string[];
    first_sentence?: string[];
  }>;
}

interface OpenLibraryWorkResponse {
  description?: string | { value?: string };
  subjects?: string[];
}

interface WikiSearchResponse {
  query?: {
    search?: Array<{
      title?: string;
      snippet?: string;
    }>;
  };
}

interface WikiSummaryResponse {
  title?: string;
  extract?: string;
  description?: string;
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'WordWizzEducationApp/1.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function queryGoogleBooks(title: string) {
  const url = `https://www.googleapis.com/books/v1/volumes?q=intitle:${encodeURIComponent(
    title
  )}&langRestrict=en&maxResults=5`;
  const data = await fetchJsonWithTimeout<GoogleBooksResponse>(url);
  const items = data?.items || [];
  if (items.length === 0) return null;

  const lower = title.toLowerCase();
  const best =
    items.find((it) => (it.volumeInfo?.title || '').toLowerCase() === lower && it.volumeInfo?.description) ||
    items.find((it) => Boolean(it.volumeInfo?.description)) ||
    items[0];

  const info = best?.volumeInfo;
  if (!info?.title) return null;

  return {
    title: info.subtitle ? `${info.title}: ${info.subtitle}` : info.title,
    author: info.authors?.join(', ') || '',
    publishedYear: info.publishedDate ? info.publishedDate.slice(0, 4) : '',
    subjects: (info.categories || []).slice(0, 5),
    description: info.description ? stripHtmlTags(info.description) : '',
  };
}

async function queryOpenLibrary(title: string) {
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&limit=5`;
  const data = await fetchJsonWithTimeout<OpenLibrarySearchResponse>(url);
  const docs = data?.docs || [];
  if (docs.length === 0) return null;

  const doc = docs.find((d) => d.key && d.author_name?.length) || docs[0];
  let workDescription = '';
  let workSubjects: string[] = [];

  if (doc.key && doc.key.startsWith('/works/')) {
    const work = await fetchJsonWithTimeout<OpenLibraryWorkResponse>(
      `https://openlibrary.org${doc.key}.json`,
      4500
    );
    if (work) {
      if (typeof work.description === 'string') {
        workDescription = stripHtmlTags(work.description);
      } else if (work.description && typeof work.description.value === 'string') {
        workDescription = stripHtmlTags(work.description.value);
      }
      if (Array.isArray(work.subjects)) {
        workSubjects = work.subjects.slice(0, 6);
      }
    }
  }

  return {
    title: doc.title || title,
    author: doc.author_name?.join(', ') || '',
    publishedYear: doc.first_publish_year ? String(doc.first_publish_year) : '',
    subjects: workSubjects.length > 0 ? workSubjects : (doc.subject || []).slice(0, 6),
    description: workDescription || (doc.first_sentence?.[0] ? stripHtmlTags(doc.first_sentence[0]) : ''),
  };
}

async function queryWikipediaBook(title: string) {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    `${title} book novel`
  )}&srlimit=3&format=json&origin=*`;
  const searchData = await fetchJsonWithTimeout<WikiSearchResponse>(searchUrl);
  const firstHit = searchData?.query?.search?.[0];
  if (!firstHit?.title) return null;

  const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
    firstHit.title.replace(/ /g, '_')
  )}`;
  const summary = await fetchJsonWithTimeout<WikiSummaryResponse>(summaryUrl);
  if (!summary?.extract) return null;

  const descLower = (summary.description || '').toLowerCase();
  const extractLower = summary.extract.toLowerCase();
  const looksLikeBook =
    descLower.includes('novel') ||
    descLower.includes('book') ||
    descLower.includes('story') ||
    descLower.includes('play') ||
    descLower.includes('poem') ||
    extractLower.includes('novel') ||
    extractLower.includes('written by') ||
    extractLower.includes('published in') ||
    extractLower.includes('book by');

  if (!looksLikeBook) return null;

  return {
    title: summary.title || title,
    extract: stripHtmlTags(summary.extract),
  };
}

export async function lookupBookContextOnWeb(bookTitle: string): Promise<WebBookLookupResult> {
  const cleanTitle = bookTitle.trim().slice(0, 120);
  if (cleanTitle.length < 2) {
    throw new Error('Enter a book title to search on the web.');
  }

  const [gb, ol, wiki] = await Promise.all([
    queryGoogleBooks(cleanTitle),
    queryOpenLibrary(cleanTitle),
    queryWikipediaBook(cleanTitle),
  ]);

  if (!gb && !ol && !wiki) {
    throw new Error(`No matching book details were found on the web for "${cleanTitle}".`);
  }

  const resolvedTitle = gb?.title || ol?.title || wiki?.title || cleanTitle;
  const author = gb?.author || ol?.author || '';
  const publishedYear = gb?.publishedYear || ol?.publishedYear || '';
  const subjects = Array.from(new Set([...(gb?.subjects || []), ...(ol?.subjects || [])])).slice(0, 6);

  const paragraphs: string[] = [];
  const metaParts = [`Book: ${resolvedTitle}`];
  if (author) metaParts.push(`Author: ${author}`);
  if (publishedYear) metaParts.push(`Published: ${publishedYear}`);
  if (subjects.length > 0) metaParts.push(`Topics: ${subjects.join(', ')}`);
  paragraphs.push(metaParts.join(' | '));

  if (wiki?.extract) {
    paragraphs.push(wiki.extract);
  }
  const description = gb?.description || ol?.description || '';
  if (description && description !== wiki?.extract) {
    paragraphs.push(description);
  }

  const sourceNames: string[] = [];
  if (gb) sourceNames.push('Google Books');
  if (ol) sourceNames.push('Open Library');
  if (wiki) sourceNames.push('Wikipedia');

  return {
    resolvedTitle,
    author,
    publishedYear,
    subjects,
    contextText: paragraphs.join('\n\n'),
    sourceName: sourceNames.join(' & '),
  };
}
