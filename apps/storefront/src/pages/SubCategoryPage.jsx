import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import ProductCard from '../components/ui/ProductCard';
import RevealOnScroll from '../components/ui/RevealOnScroll';
import Button from '../components/ui/Button';
import { useProducts } from '../hooks/useProducts';
import { api } from '../lib/api';
import {
  useShopFilters,
  useFilterOptions,
  FilterSidebar,
  FilterToolbar,
} from '../components/shop/ProductFilters';

// The subcategory (and so its category) is fixed by the page.
const HIDDEN_FILTERS = ['category', 'subcategory'];

export default function SubCategoryPage() {
  const { subCategorySlug } = useParams();
  const [visibleCount, setVisibleCount] = useState(12);
  const filters = useShopFilters(HIDDEN_FILTERS);
  const options = useFilterOptions();
  const [subCategory, setSubCategory] = useState(null);
  const [loadingInfo, setLoadingInfo] = useState(false);

  // Fetch SubCategory Details
  useEffect(() => {
    if (subCategorySlug) {
      let active = true;
      const fetchInfo = async () => {
        setLoadingInfo(true);
        try {
          const { data } = await api.get(`/catalog/subcategories/${subCategorySlug}`);
          if (active && data) {
            setSubCategory(data);
          }
        } catch (err) {
          console.error("Failed to load sub-category", err);
        } finally {
          if (active) setLoadingInfo(false);
        }
      };
      fetchInfo();
      return () => { active = false; };
    }
  }, [subCategorySlug]);

  const query = { ...filters.query, limit: 500 };
  if (subCategorySlug && subCategory) query.subcategory = subCategory._id;

  const shouldFetchProducts = subCategorySlug && subCategory;
  const { products, loading: loadingProducts } = useProducts(shouldFetchProducts ? query : { _skip: true });

  const loading = loadingInfo || loadingProducts;

  // Reset visible count when route or any filter/sort changes
  const queryKey = JSON.stringify(query);
  useEffect(() => {
    setVisibleCount(12);
  }, [subCategorySlug, queryKey]);

  let pageTitle = subCategory ? subCategory.name : subCategorySlug?.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');

  const visibleProducts = products.slice(0, visibleCount);
  const hasMore = visibleProducts.length < products.length;

  const handleLoadMore = () => {
    setVisibleCount(prev => prev + 12);
  };

  return (
    <div className="bg-cream min-h-screen pt-32 md:pt-40 pb-16 md:pb-24">
      <div className="max-w-7xl mx-auto px-6 md:px-10">
        
        {/* Header Section */}
        <div className="mb-10 md:mb-16 text-center">
          <div className="flex items-center justify-center gap-2 text-xs md:text-sm text-charcoal/60 mb-4 font-sans">
            <Link to="/" className="hover:text-pink-primary transition-colors">Home</Link>
            <ChevronRight className="w-3 h-3 md:w-4 md:h-4" />
            <span className="text-charcoal capitalize">{pageTitle}</span>
          </div>
          <h1 className="font-serif text-4xl md:text-5xl text-charcoal mb-4">{pageTitle}</h1>
          {subCategory && subCategory.description && (
            <p className="max-w-2xl mx-auto text-charcoal/70 font-sans">{subCategory.description}</p>
          )}
        </div>

        <div className="flex flex-col lg:flex-row gap-8 lg:gap-12">
          <FilterSidebar filters={filters} options={options} hidden={HIDDEN_FILTERS} />

          <div className="flex-1 min-w-0">
            <FilterToolbar
              filters={filters}
              options={options}
              hidden={HIDDEN_FILTERS}
              productCount={products.length}
              visibleCount={visibleProducts.length}
            />

        {/* Product Grid or Empty State */}
        {loading ? (
          <div className="flex justify-center items-center py-32">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-pink-primary"></div>
          </div>
        ) : products.length > 0 ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 md:gap-6">
              {visibleProducts.map((product, idx) => (
                <RevealOnScroll key={product.id} delay={(idx % 12) * 0.05} className="h-full">
                  <ProductCard product={product} layout="vertical" />
                </RevealOnScroll>
              ))}
            </div>

            {hasMore && (
              <div className="flex justify-center mt-12 md:mt-16">
                <Button variant="outline" onClick={handleLoadMore} className="px-8 py-3">
                  Load More
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <h2 className="font-serif text-2xl md:text-3xl text-charcoal mb-4">No products found</h2>
            {filters.activeCount > 0 ? (
              <>
                <p className="text-charcoal/60 mb-8 max-w-md font-sans">
                  We couldn't find any products matching your selected filters. Try clearing some filters.
                </p>
                <Button variant="outline" onClick={filters.clearAll}>Clear All Filters</Button>
              </>
            ) : (
              <>
                <p className="text-charcoal/60 mb-8 max-w-md font-sans">
                  We couldn't find any products in this sub-category right now. Check back later or explore our other collections.
                </p>
                <Link to="/">
                  <Button variant="primary">Back to Home</Button>
                </Link>
              </>
            )}
          </div>
        )}
          </div>
        </div>
      </div>
    </div>
  );
}
