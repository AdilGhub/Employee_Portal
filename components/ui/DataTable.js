'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import Button from './Button';
import { EmptyState, LoadingSkeleton } from './States';

export function Pagination({ page, totalPages, totalItems, onPageChange }) {
  if (totalPages <= 1) return null;

  return (
    <div className="ds-pagination">
      <span>
        Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({totalItems} items)
      </span>
      <div style={{ display: 'flex', gap: '0.4rem' }}>
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={14} />
          Prev
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight size={14} />
        </Button>
      </div>
    </div>
  );
}

export default function DataTable({
  columns = [],
  rows = [],
  rowKey = 'id',
  loading = false,
  searchable = false,
  searchPlaceholder = 'Search...',
  searchKeys = [],
  filterSlot = null,
  pageSize = 10,
  emptyTitle = 'No matching records',
  emptyDescription = 'Try adjusting your search or filter criteria.',
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => {
      const keys = searchKeys.length ? searchKeys : columns.map((c) => c.key);
      return keys.some((k) => String(row[k] ?? '').toLowerCase().includes(q));
    });
  }, [rows, query, searchKeys, columns]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div>
      {(searchable || filterSlot) && (
        <div className="ds-toolbar">
          {searchable && (
            <div className="topbar-search" style={{ maxWidth: '300px' }}>
              <Search size={15} className="topbar-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="ds-input"
                placeholder={searchPlaceholder}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                aria-label={searchPlaceholder}
              />
            </div>
          )}
          {filterSlot && <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>{filterSlot}</div>}
        </div>
      )}

      {loading ? (
        <div className="card">
          <LoadingSkeleton rows={5} height={22} />
        </div>
      ) : pagedRows.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <>
          <div className="ds-table-wrap">
            <table className="ds-table">
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th key={col.key}>{col.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((row, idx) => (
                  <tr key={row[rowKey] ?? idx}>
                    {columns.map((col) => (
                      <td key={col.key}>
                        {col.render ? col.render(row) : row[col.key] ?? '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalItems={filteredRows.length}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
