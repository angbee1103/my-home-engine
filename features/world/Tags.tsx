import type { Tag } from "@/lib/world/view";
import styles from "./world.module.css";
export function Tags({ tags }: { tags: Tag[] }) {
  return (
    <span className={styles.tags}>
      {tags.map((t) => (
        <span key={t.t} data-tone={t.tone || undefined}>
          {t.t}
        </span>
      ))}
    </span>
  );
}
