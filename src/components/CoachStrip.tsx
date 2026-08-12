import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { Icon } from './ui/Icon';
import type { CoachMessage, CoachTone } from '@/domain/coach';

/**
 * Coach messages.
 *
 * At most two are shown at once, highest priority first, and the rest are
 * behind a disclosure. Flooding the interface with advice is how a coaching
 * feature becomes wallpaper, so the cap is enforced here rather than left to
 * each screen.
 */
const TONE_STYLES: Record<CoachTone, { wrap: string; icon: string; name: string }> = {
  push: { wrap: 'border-accent/30 bg-accent-soft/60', icon: 'text-accent', name: 'bolt' },
  warn: { wrap: 'border-warn/30 bg-warn/8', icon: 'text-warn', name: 'alert' },
  good: { wrap: 'border-ok/25 bg-ok/8', icon: 'text-ok', name: 'check' },
  neutral: { wrap: 'border-line bg-surface-2', icon: 'text-ink-3', name: 'info' },
};

export function CoachStrip({
  messages,
  className,
  limit = 2,
}: {
  messages: CoachMessage[];
  className?: string;
  limit?: number;
}) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);

  if (!messages.length) return null;
  const shown = expanded ? messages : messages.slice(0, limit);
  const hidden = messages.length - shown.length;

  return (
    <div className={cn('space-y-2', className)}>
      {shown.map((message) => {
        const style = TONE_STYLES[message.tone];
        return (
          <div
            key={message.id}
            className={cn('flex items-start gap-2.5 rounded-md border px-3 py-2.5', style.wrap)}
          >
            <Icon name={style.name} size={16} className={cn('mt-0.5', style.icon)} />
            <p className="min-w-0 flex-1 text-[0.85rem] leading-snug text-ink">{message.text}</p>
            {message.action ? (
              <button
                type="button"
                onClick={() => navigate(message.action!.to)}
                className="shrink-0 self-center whitespace-nowrap rounded-sm px-2 py-1 text-[0.79rem] font-semibold text-accent hover:bg-accent/10"
              >
                {message.action.label}
              </button>
            ) : null}
          </div>
        );
      })}

      {hidden > 0 && !expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="px-1 text-[0.79rem] font-medium text-ink-3 hover:text-ink-2"
        >
          {hidden} more {hidden === 1 ? 'note' : 'notes'}
        </button>
      ) : null}
      {expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="px-1 text-[0.79rem] font-medium text-ink-3 hover:text-ink-2"
        >
          Show less
        </button>
      ) : null}
    </div>
  );
}
