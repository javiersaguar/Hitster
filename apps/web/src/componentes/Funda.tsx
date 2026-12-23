import { useEffect, useState } from 'react';
import { coverUrl, remoteCover } from '../caratulas';

interface Props {
  card: { id: string; title: string; artist: string; cover?: string };
  className?: string;
  /** Qué enseñar si la canción no tiene carátula. */
  empty?: boolean;
}

/** Carátula de una carta. En un mando, la imagen está en la pantalla y se le pide a ella. */
export function Funda({ card, className, empty = false }: Props) {
  const cover = coverUrl(card);
  const [asked, setAsked] = useState<{ cover: string; url: string | null } | null>(null);
  const remote = remoteCover(cover);
  useEffect(() => {
    if (!remote || !cover) return;
    let alive = true;
    void remote.then((url) => alive && setAsked({ cover, url }));
    return () => {
      alive = false;
    };
  }, [cover, remote]);

  const src = remote ? (asked?.cover === cover ? asked?.url : null) : cover;
  if (src) return <img className={className} src={src} alt="" />;
  return empty || remote ? <span className={`${className ?? ''} carta-funda-vacia`} aria-hidden="true" /> : null;
}
