import { Search } from 'lucide-react';
import type { SortOption, StatusFilter } from '../types';

interface FilterBarProps {
  categories: string[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  statusFilter: StatusFilter;
  onChangeStatus: (st: StatusFilter) => void;
  sortBy: SortOption;
  onChangeSort: (s: SortOption) => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  resultCount: number;
  liveCount: number;
}

const STATUS_ITEMS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All Drops' },
  { id: 'live', label: 'Live' },
  { id: 'ending-soon', label: 'Closing Fast' },
  { id: 'buy-now', label: 'Insta-Cop' },
  { id: 'archive', label: 'Sold' },
];

export function FilterBar({
  categories,
  selectedCategory,
  onSelectCategory,
  statusFilter,
  onChangeStatus,
  sortBy,
  onChangeSort,
  searchQuery,
  onChangeSearch,
  resultCount,
  liveCount,
}: FilterBarProps) {
  return (
    <section className="filter-section" aria-label="Drop Filters">
      <div className="filter-top-row">
        <div>
          <h2 className="section-heading">LIVE 1-OF-1 FLOOR</h2>
          <p className="section-sub">
            {resultCount} RARE {resultCount === 1 ? 'PIECE' : 'PIECES'} SHOWN // {liveCount} LIVE RIGHT NOW
          </p>
        </div>

        <div className="filter-controls">
          <div className="search-box">
            <Search size={15} />
            <input
              type="search"
              placeholder="Search artist, hoodie, canvas, rug…"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
            />
          </div>

          <select
            className="select-pill"
            value={sortBy}
            onChange={(e) => onChangeSort(e.target.value as SortOption)}
            aria-label="Sort auction drops"
          >
            <option value="curated">Sort: Featured Heat</option>
            <option value="ending-soonest">Sort: Closing Soonest</option>
            <option value="highest-bid">Sort: Highest Bid</option>
            <option value="most-active">Sort: Most Hype</option>
            <option value="newest">Sort: Freshly Dropped</option>
          </select>
        </div>
      </div>

      <div className="chip-row">
        <div className="chip-group">
          {['All', ...categories].map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip ${selectedCategory === cat ? 'active' : ''}`}
              onClick={() => onSelectCategory(cat)}
            >
              {cat === 'All' ? 'All Heat' : cat}
            </button>
          ))}
        </div>

        <div className="status-tabs" role="tablist">
          {STATUS_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === item.id}
              className={`status-tab ${statusFilter === item.id ? 'active' : ''}`}
              onClick={() => onChangeStatus(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
