import { useState } from 'react';
import { useAppStore } from '../stores/appStore';

function relativeTime(isoString: string | null): string {
  if (!isoString) return '';
  const diff = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `${days}d`;
}

export default function Watchlist() {
  const {
    watchlist,
    symbol,
    symbolInfo,
    setSymbol,
    addToWatchlist,
    removeFromWatchlist,
  } = useAppStore();

  const [isExpanded, setIsExpanded] = useState(true);

  const isInWatchlist = watchlist.some(
    (w) => w.symbol === symbol?.toUpperCase()
  );

  return (
    <div className="mb-3">
      <h3
        className="text-[10px] uppercase tracking-wider text-chart-text mb-1 font-medium flex items-center justify-between cursor-pointer select-none"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <span>Watchlist</span>
        <span className="text-[8px]">{isExpanded ? '\u25BE' : '\u25B8'}</span>
      </h3>

      {isExpanded && (
        <div className="space-y-0">
          {/* Add current symbol button */}
          {symbol && !isInWatchlist && (
            <button
              onClick={() => addToWatchlist(symbol)}
              className="text-[10px] text-chart-text hover:text-wave-impulse w-full text-left px-2 py-0.5 transition-colors"
              title={`Add ${symbol} to watchlist`}
            >
              ★ Add {symbol}
            </button>
          )}

          {/* Watchlist items */}
          {watchlist.map((item) => (
            <div
              key={item.symbol}
              className="flex items-center gap-1 px-2 py-0.5 group"
            >
              <button
                onClick={() => setSymbol(item.symbol)}
                className={`flex-1 text-left text-[11px] truncate transition-colors ${
                  item.symbol === symbol?.toUpperCase()
                    ? 'text-wave-impulse font-medium'
                    : 'text-chart-text hover:text-chart-text-bright'
                }`}
                title={item.name || item.symbol}
              >
                {item.symbol}
              </button>
              {item.last_analysis_at && (
                <span
                  className="text-[8px] text-chart-text opacity-50 shrink-0"
                  title={item.last_analysis_at}
                >
                  {relativeTime(item.last_analysis_at)}
                </span>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  removeFromWatchlist(item.symbol);
                }}
                className="text-[9px] text-chart-text opacity-0 group-hover:opacity-100 hover:text-bearish transition-opacity"
                title={`Remove ${item.symbol}`}
              >
                ✕
              </button>
            </div>
          ))}

          {watchlist.length === 0 && !symbol && (
            <p className="text-[9px] text-chart-text px-2 italic">
              No symbols saved
            </p>
          )}
        </div>
      )}
    </div>
  );
}
