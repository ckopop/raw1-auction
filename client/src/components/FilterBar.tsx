import { useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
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
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live' },
  { id: 'ending-soon', label: 'Ending Soon' },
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
}: FilterBarProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeFiltersCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'curated' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  return (
    <section className="filter-section" aria-label="Catalogue Controls">
      <div className="filter-compact-bar">
        <div className="chip-group">
          {['All', ...categories].map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip ${selectedCategory === cat ? 'active' : ''}`}
              onClick={() => onSelectCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`filter-toggle-btn ${filtersOpen || activeFiltersCount > 0 ? 'active' : ''}`}
          onClick={() => setFiltersOpen((o) => !o)}
          aria-expanded={filtersOpen}
        >
          {filtersOpen ? <X size={13} /> : <SlidersHorizontal size={13} />}
          <span>Filters{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}</span>
        </button>
      </div>

      {filtersOpen && (
        <div className="filter-drawer">
          <div className="search-box">
            <Search size={14} />
            <input
              type="search"
              placeholder="Search piece, creator, category…"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
            />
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

          <select
            className="select-pill"
            value={sortBy}
            onChange={(e) => onChangeSort(e.target.value as SortOption)}
            aria-label="Sort lots"
          >
            <option value="curated">Sort: Curated</option>
            <option value="ending-soonest">Closing Soonest</option>
            <option value="highest-bid">Highest Bid</option>
            <option value="most-active">Most Active</option>
            <option value="newest">Newest</option>
          </select>

          <span className="filter-count">{resultCount} lots</span>
        </div>
      )}
    </section>
  );
}
