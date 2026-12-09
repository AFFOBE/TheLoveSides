import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X, ChevronDown, ChevronUp } from 'lucide-react';
import clsx from 'clsx';
import Button from '../ui/Button';
import { useCollections } from '../../hooks/useCollections';
import { useRooms } from '../../hooks/useRooms';
import { useColors } from '../../hooks/useColors';
import { useCategories } from '../../hooks/useCategories';
import { useSubCategories } from '../../hooks/useSubCategories';

// URL params that count as "filters" (sort and search query are not filters).
const FILTER_KEYS = ['collection', 'room', 'category', 'subcategory', 'color', 'minPrice', 'maxPrice', 'inStock'];

/**
 * Reads/writes product filters from the URL search params.
 *
 * `hidden` lists filter keys that the page fixes itself (e.g. `category` on a
 * category page). Those are ignored in the URL so they can't conflict with the
 * page's own scope.
 */
export function useShopFilters(hidden = []) {
  const [searchParams, setSearchParams] = useSearchParams();
  const read = (key) => (hidden.includes(key) ? '' : searchParams.get(key) || '');

  const values = {
    collection: read('collection'),
    room: read('room'),
    category: read('category'),
    subcategory: read('subcategory'),
    color: read('color'),
    minPrice: read('minPrice'),
    maxPrice: read('maxPrice'),
    inStock: read('inStock') === 'true',
    q: searchParams.get('q') || '',
    sort: searchParams.get('sort') || 'newest',
  };

  const updateParams = (updates) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      Object.entries(updates).forEach(([key, value]) => {
        if (value) next.set(key, value);
        else next.delete(key);
      });
      return next;
    }, { replace: true });
  };

  const updateParam = (key, value) => updateParams({ [key]: value });

  const clearAll = () => {
    const updates = {};
    FILTER_KEYS.forEach(k => { updates[k] = ''; });
    updateParams(updates);
  };

  // Query params for the products API, built from the active filters.
  const query = {};
  FILTER_KEYS.forEach(k => {
    if (k === 'inStock') { if (values.inStock) query.inStock = 'true'; }
    else if (values[k]) query[k] = values[k];
  });
  if (values.q) query.q = values.q;
  if (values.sort) query.sort = values.sort;

  const activeCount = [
    values.collection, values.room, values.category, values.subcategory,
    values.color, values.minPrice, values.maxPrice, values.inStock,
  ].filter(Boolean).length;

  return { values, query, updateParam, updateParams, clearAll, activeCount };
}

const Accordion = ({ title, children, defaultOpen = true }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-charcoal/10 py-4 last:border-b-0">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between text-sm font-semibold text-charcoal uppercase tracking-wider group"
      >
        {title}
        <span className="text-charcoal/50 group-hover:text-charcoal transition-colors">
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>
      <div className={clsx("overflow-hidden transition-all duration-300 ease-in-out", isOpen ? "max-h-[500px] opacity-100 mt-4 overflow-y-auto" : "max-h-0 opacity-0")}>
        {children}
      </div>
    </div>
  );
};

const LoadingLines = ({ count = 3 }) => (
  <div className="animate-pulse space-y-2">
    {Array.from({ length: count }).map((_, i) => <div key={i} className="h-4 bg-charcoal/10 rounded w-2/3"></div>)}
  </div>
);

const OptionList = ({ allLabel, items, selected, onSelect }) => (
  <div className="space-y-2">
    <button
      onClick={() => onSelect('')}
      className={clsx(
        "block text-sm transition-colors text-left",
        selected === '' ? "text-pink-primary font-medium" : "text-charcoal/70 hover:text-charcoal"
      )}
    >
      {allLabel}
    </button>
    {items.map(item => (
      <button
        key={item._id}
        onClick={() => onSelect(item.slug)}
        className={clsx(
          "block text-sm transition-colors text-left",
          selected === item.slug ? "text-pink-primary font-medium" : "text-charcoal/70 hover:text-charcoal"
        )}
      >
        {item.name}
      </button>
    ))}
  </div>
);

/** Loads all option lists used by the filter panel and chips. */
export function useFilterOptions() {
  const { collections, loading: collectionsLoading } = useCollections();
  const { rooms, loading: roomsLoading } = useRooms();
  const { colors, loading: colorsLoading } = useColors();
  const { categories, loading: categoriesLoading } = useCategories();
  const { subCategories, loading: subCategoriesLoading } = useSubCategories();
  return {
    collections, collectionsLoading,
    rooms, roomsLoading,
    colors, colorsLoading,
    categories, categoriesLoading,
    subCategories, subCategoriesLoading,
  };
}

/**
 * The accordion list of filters.
 *
 * - `hidden`: filter keys not to show (fixed by the page).
 * - `scopeCategoryId`: when set, the subcategory list only shows
 *   subcategories of that category.
 */
export function FilterPanel({ filters, options, hidden = [], scopeCategoryId = null }) {
  const { values, updateParam, updateParams } = filters;
  const {
    collections, collectionsLoading, rooms, roomsLoading, colors, colorsLoading,
    categories, categoriesLoading, subCategories, subCategoriesLoading,
  } = options;

  const [priceInput, setPriceInput] = useState({ min: values.minPrice, max: values.maxPrice });

  // Keep the inputs in sync when the URL changes (chip removed, clear all...)
  useEffect(() => {
    setPriceInput({ min: values.minPrice, max: values.maxPrice });
  }, [values.minPrice, values.maxPrice]);

  const applyPriceFilter = () => {
    let { min, max } = priceInput;
    // If the user typed the range backwards, fix it automatically.
    if (min !== '' && max !== '' && Number(min) > Number(max)) {
      [min, max] = [max, min];
      setPriceInput({ min, max });
    }
    updateParams({ minPrice: min, maxPrice: max });
  };

  const show = (key) => !hidden.includes(key);

  // Which category the subcategory list should be limited to.
  let subCategoryScope = scopeCategoryId;
  if (!subCategoryScope && values.category) {
    subCategoryScope = categories.find(c => c.slug === values.category)?._id || null;
  }
  const visibleSubCategories = subCategoryScope
    ? subCategories.filter(sub => (sub.categoryIds || []).map(String).includes(String(subCategoryScope)))
    : subCategories;

  return (
    <div className="font-sans">
      {/* Availability */}
      {show('inStock') && (
        <Accordion title="Availability">
          <label className="flex items-center gap-3 cursor-pointer group">
            <div className="relative flex items-center">
              <input
                type="checkbox"
                className="w-5 h-5 border-2 border-charcoal/20 rounded bg-transparent appearance-none checked:bg-pink-primary checked:border-pink-primary transition-colors cursor-pointer"
                checked={values.inStock}
                onChange={(e) => updateParam('inStock', e.target.checked ? 'true' : '')}
              />
              {values.inStock && (
                <svg className="absolute w-3 h-3 left-1 text-white pointer-events-none" viewBox="0 0 14 14" fill="none">
                  <path d="M3 8L6 11L11 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </div>
            <span className="text-sm text-charcoal/70 group-hover:text-charcoal transition-colors">In Stock Only</span>
          </label>
        </Accordion>
      )}

      {/* Price */}
      {show('price') && (
        <Accordion title="Price">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal/50 text-sm">₹</span>
                <input
                  type="number"
                  placeholder="Min"
                  value={priceInput.min}
                  onChange={(e) => setPriceInput(p => ({ ...p, min: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') applyPriceFilter(); }}
                  className="w-full pl-7 pr-3 py-2 border border-charcoal/20 rounded text-sm focus:outline-none focus:border-pink-primary"
                />
              </div>
              <span className="text-charcoal/40">-</span>
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal/50 text-sm">₹</span>
                <input
                  type="number"
                  placeholder="Max"
                  value={priceInput.max}
                  onChange={(e) => setPriceInput(p => ({ ...p, max: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') applyPriceFilter(); }}
                  className="w-full pl-7 pr-3 py-2 border border-charcoal/20 rounded text-sm focus:outline-none focus:border-pink-primary"
                />
              </div>
            </div>
            <Button variant="outline" className="w-full py-2 text-xs" onClick={applyPriceFilter}>
              Apply Price
            </Button>
          </div>
        </Accordion>
      )}

      {/* Categories */}
      {show('category') && (
        <Accordion title="Categories" defaultOpen={false}>
          {categoriesLoading ? <LoadingLines /> : (
            <OptionList
              allLabel="All Categories"
              items={categories}
              selected={values.category}
              onSelect={(slug) => updateParams({ category: slug, subcategory: '' })}
            />
          )}
        </Accordion>
      )}

      {/* Subcategories */}
      {show('subcategory') && (subCategoriesLoading || visibleSubCategories.length > 0) && (
        <Accordion title="Subcategories" defaultOpen={hidden.includes('category')}>
          {subCategoriesLoading ? <LoadingLines /> : (
            <OptionList
              allLabel="All Subcategories"
              items={visibleSubCategories}
              selected={values.subcategory}
              onSelect={(slug) => updateParam('subcategory', slug)}
            />
          )}
        </Accordion>
      )}

      {/* Collections */}
      {show('collection') && (
        <Accordion title="Collections" defaultOpen={false}>
          {collectionsLoading ? <LoadingLines /> : (
            <OptionList
              allLabel="All Collections"
              items={collections}
              selected={values.collection}
              onSelect={(slug) => updateParam('collection', slug)}
            />
          )}
        </Accordion>
      )}

      {/* Rooms */}
      {show('room') && (
        <Accordion title="Rooms" defaultOpen={false}>
          {roomsLoading ? <LoadingLines count={4} /> : (
            <OptionList
              allLabel="All Rooms"
              items={rooms}
              selected={values.room}
              onSelect={(slug) => updateParam('room', slug)}
            />
          )}
        </Accordion>
      )}

      {/* Colors */}
      {show('color') && (
        <Accordion title="Colors" defaultOpen={false}>
          {colorsLoading ? (
            <div className="flex gap-3 animate-pulse">
              {[1, 2, 3, 4].map(i => <div key={i} className="w-8 h-8 rounded-full bg-charcoal/10"></div>)}
            </div>
          ) : colors.length > 0 ? (
            <div className="flex flex-wrap gap-3">
              {colors.map(color => (
                <button
                  key={color.id}
                  onClick={() => updateParam('color', values.color === color.label ? '' : color.label)}
                  className={clsx(
                    "w-8 h-8 rounded-full border-2 transition-all duration-300",
                    values.color === color.label ? "border-pink-primary scale-110" : "border-transparent hover:scale-110 shadow-sm"
                  )}
                  style={{ backgroundColor: color.hex }}
                  title={color.label}
                  aria-label={`Filter by ${color.label}`}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-charcoal/60">No colors available</p>
          )}
        </Accordion>
      )}
    </div>
  );
}

const Chip = ({ children, onRemove }) => (
  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-charcoal/10 rounded-full text-charcoal">
    {children}
    <button onClick={onRemove} className="hover:text-pink-primary" aria-label="Remove filter"><X className="w-3.5 h-3.5" /></button>
  </span>
);

/** Row of removable chips for the active filters. */
export function ActiveFilterChips({ filters, options }) {
  const { values, updateParam, updateParams, clearAll, activeCount } = filters;
  const { collections, rooms, categories, subCategories } = options;
  if (activeCount === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 font-sans text-sm items-center pt-2 border-t border-charcoal/5 lg:border-t-0 lg:pt-0">
      <span className="text-charcoal/60 text-xs uppercase tracking-wider mr-2 hidden lg:inline-block">Active:</span>
      {values.collection && (
        <Chip onRemove={() => updateParam('collection', '')}>
          Collection: {collections?.find(c => c.slug === values.collection)?.name || values.collection}
        </Chip>
      )}
      {values.room && (
        <Chip onRemove={() => updateParam('room', '')}>
          Room: {rooms?.find(r => r.slug === values.room)?.name || values.room}
        </Chip>
      )}
      {values.category && (
        <Chip onRemove={() => updateParams({ category: '', subcategory: '' })}>
          Category: {categories?.find(c => c.slug === values.category)?.name || values.category}
        </Chip>
      )}
      {values.subcategory && (
        <Chip onRemove={() => updateParam('subcategory', '')}>
          Subcategory: {subCategories?.find(s => s.slug === values.subcategory)?.name || values.subcategory}
        </Chip>
      )}
      {values.color && (
        <Chip onRemove={() => updateParam('color', '')}>Color: {values.color}</Chip>
      )}
      {(values.minPrice || values.maxPrice) && (
        <Chip onRemove={() => updateParams({ minPrice: '', maxPrice: '' })}>
          Price: {values.minPrice ? `₹${values.minPrice}` : '0'} - {values.maxPrice ? `₹${values.maxPrice}` : 'Any'}
        </Chip>
      )}
      {values.inStock && (
        <Chip onRemove={() => updateParam('inStock', '')}>In Stock</Chip>
      )}
      {activeCount > 1 && (
        <button onClick={clearAll} className="text-xs text-charcoal/60 hover:text-pink-primary underline ml-2">Clear all</button>
      )}
    </div>
  );
}

/** Desktop sticky sidebar with the filter panel. */
export function FilterSidebar({ filters, ...panelProps }) {
  return (
    <div className="hidden lg:block w-64 shrink-0">
      <div className="sticky top-32">
        <div className="flex items-center justify-between mb-4 border-b border-charcoal/20 pb-4">
          <h2 className="font-serif text-xl text-charcoal">Filters</h2>
          {filters.activeCount > 0 && (
            <button
              onClick={filters.clearAll}
              className="text-xs text-charcoal/60 hover:text-pink-primary font-sans transition-colors uppercase tracking-wider"
            >
              Clear All
            </button>
          )}
        </div>
        <FilterPanel filters={filters} {...panelProps} />
      </div>
    </div>
  );
}

/**
 * Bar with the mobile "Filters" button, product count, sort dropdown and
 * active filter chips, plus the mobile filter drawer.
 */
export function FilterToolbar({ filters, options, productCount, visibleCount, ...panelProps }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { values, updateParam, clearAll, activeCount } = filters;

  return (
    <>
      <div className="flex flex-col gap-4 py-4 border-y border-charcoal/10 mb-6">
        <div className="flex justify-between items-center">
          <button
            onClick={() => setDrawerOpen(true)}
            className="lg:hidden flex items-center gap-2 text-sm text-charcoal font-medium font-sans hover:text-pink-primary transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Filters {activeCount > 0 && `(${activeCount})`}
          </button>

          <span className="hidden lg:inline-block text-sm text-charcoal font-medium font-sans">
            Showing {visibleCount} of {productCount} products
          </span>

          <div className="flex items-center gap-3">
            <label htmlFor="sort" className="text-sm text-charcoal/60 hidden sm:block font-sans">Sort by:</label>
            <select
              id="sort"
              value={values.sort}
              onChange={(e) => updateParam('sort', e.target.value === 'newest' ? '' : e.target.value)}
              className="bg-transparent border border-charcoal/20 rounded px-3 py-1.5 text-sm text-charcoal focus:outline-none focus:border-pink-primary cursor-pointer font-sans"
            >
              <option value="newest">Newest</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="bestseller_auto">Best Sellers</option>
            </select>
          </div>
        </div>

        <ActiveFilterChips filters={filters} options={options} />
      </div>

      {/* Mobile Filter Drawer Overlay */}
      {drawerOpen && (
        <div
          className="fixed inset-0 bg-charcoal/50 z-[60] lg:hidden transition-opacity"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      {/* Mobile Filter Drawer */}
      <div
        className={clsx(
          "fixed inset-y-0 left-0 w-[300px] bg-cream z-[70] shadow-2xl transform transition-transform duration-300 ease-in-out lg:hidden flex flex-col",
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="p-6 border-b border-charcoal/10 flex justify-between items-center sticky top-0 bg-cream z-10 shrink-0">
          <h2 className="font-serif text-xl text-charcoal">Filters</h2>
          <div className="flex items-center gap-4">
            {activeCount > 0 && (
              <button onClick={clearAll} className="text-xs text-charcoal/60 hover:text-pink-primary font-sans uppercase">Clear All</button>
            )}
            <button onClick={() => setDrawerOpen(false)} className="text-charcoal/60 hover:text-charcoal" aria-label="Close filters">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="p-6 flex-1 overflow-y-auto">
          <FilterPanel filters={filters} options={options} {...panelProps} />
        </div>
        <div className="p-6 border-t border-charcoal/10 sticky bottom-0 bg-cream shrink-0">
          <Button variant="primary" className="w-full" onClick={() => setDrawerOpen(false)}>
            Show {productCount} Products
          </Button>
        </div>
      </div>
    </>
  );
}
