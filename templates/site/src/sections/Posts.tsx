import { Picture } from "../components/Picture";
import { SectionHead } from "../components/SectionHead";
import { ItemTitle } from "../components/SectionTitle";
import { useSite } from "../lib/context";
import { useEffect } from "react";
import { postDates, postSlugs, sortedPosts } from "../lib/posts";
import { uiText } from "../lib/i18n";
import type { PostsSection } from "../lib/types";

/** News and updates, newest first; each opens to its full text. Each post has a link of its own (#slug). */
export function Posts({ section }: { section: PostsSection }) {
  const { text, href, lang } = useSite();
  const posts = sortedPosts(section.items).slice(0, section.limit ?? section.items.length);
  const slugs = postSlugs(posts);
  // A shared link to one post ("#post-...") opens its full text.
  useEffect(() => {
    let id = "";
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return; // a malformed link ("#%E0") must never break the page
    }
    const target = id.startsWith("post-") ? document.getElementById(id)?.querySelector("details") : null;
    if (target) target.open = true;
  }, []);
  return (
    <section id={section.id ?? "news"} className="section">
      <div className="container-site flex flex-col gap-8 md:gap-10">
        <SectionHead eyebrow={section.eyebrow} heading={section.heading} intro={section.intro} />
        <ol role="list" className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post, i) => {
            const slug = slugs[i]!;
            const dates = postDates(post.date, lang);
            return (
              <li key={slug} className="post-item">
                <article id={slug} aria-labelledby={`${slug}-title`} className="card post-card reveal lift flex h-full scroll-mt-24 flex-col overflow-hidden">
                  {post.image?.src && <Picture image={post.image} sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw" className="aspect-[16/10] w-full" />}
                  <div className="flex flex-1 flex-col gap-2 p-5">
                    <ItemTitle id={`${slug}-title`} className="text-xl leading-snug">
                      {text(post.title)}
                    </ItemTitle>
                    <p className="order-first flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                      {post.tag && <span className="post-tag">{text(post.tag)}</span>}
                      <time dateTime={post.date}>
                        {dates.join(" · ")}
                      </time>
                    </p>
                    <p className="whitespace-pre-line text-muted">{text(post.summary)}</p>
                    {post.body && (
                      <details className="post-more">
                        <summary className="arrow-link">
                          {uiText("readMore", lang)}
                          <span className="sr-only">: {text(post.title)}</span>
                        </summary>
                        <p className="mt-3 whitespace-pre-line">{text(post.body)}</p>
                      </details>
                    )}
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
        {section.action && section.items.length > posts.length && (
          <a href={href(section.action.href)} className="arrow-link self-start">
            {text(section.action.label)}
          </a>
        )}
      </div>
    </section>
  );
}
