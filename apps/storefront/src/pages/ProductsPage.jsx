import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import ProductCard from '../components/ui/ProductCard';
import RevealOnScroll from '../components/ui/RevealOnScroll';
import Button from '../components/ui/Button';
import { useProducts } from '../hooks/useProducts';
import {
  useShopFilters,
  useFilterOptions,
  FilterSidebar,
  FilterToolbar,
} from '../components/shop/ProductFilters';

export default function ProductsPage() {
  const [visibleCount, setVisibleCount] = useState(12);
  const filters = useShopFilters();
  const options = useFilterOptions();
  const { values } = filters;
  const searchQuery = values.q;

  // The API returns at most `limit` products. Fetching the full catalogue (it
  // is ~0.5 MB for 126 products) lets Low→High / High→Low sorting work across
  // every product instead of only the first 100.
  const query = { ...filters.query, limit: 500 };

  const { products, loading: productsLoading } = useProducts(query);

  const visibleProducts = products.slice(0, visibleCount);
  const hasMore = visibleProducts.length < products.length;

  const handleLoadMore = () => {
    setVisibleCount(prev => prev + 12);
  };

  // Reset pagination when filters change
  const queryKey = JSON.stringify(query);
  useEffect(() => {
    setVisibleCount(12);
  }, [queryKey]);

  return (
    <div className="bg-cream min-h-screen pt-32 md:pt-40 pb-16 md:pb-24">
      <div className="max-w-7xl mx-auto px-6 md:px-10">
        
        {/* Header Section */}
        <div className="mb-8 md:mb-12">
          <div className="flex items-center gap-2 text-xs md:text-sm text-charcoal/60 mb-4 font-sans">
            <Link to="/" className="hover:text-pink-primary transition-colors">Home</Link>
            <ChevronRight className="w-3 h-3 md:w-4 md:h-4" />
            <span className="text-charcoal">Shop All</span>
          </div>
          <h1 className="font-serif text-3xl md:text-5xl text-charcoal mb-3">
            {searchQuery ? `Search Results for "${searchQuery}"` : "Shop All Products"}
          </h1>
          {!searchQuery && (
            <p className="text-charcoal/60 font-sans max-w-2xl text-sm md:text-base">
              Discover our curated collection of premium products, designed to elevate your space with timeless elegance.
            </p>
          )}
        </div>

        <div className="flex flex-col lg:flex-row gap-8 lg:gap-12">
          
          <FilterSidebar filters={filters} options={options} />

          {/* Main Content Area */}
          <div className="flex-1">
            
            <FilterToolbar
              filters={filters}
              options={options}
              productCount={products.length}
              visibleCount={visibleProducts.length}
            />

            {/* Product Grid or Empty State */}
            {productsLoading ? (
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
              <div className="flex flex-col items-center justify-center py-20 text-center border border-dashed border-charcoal/20 rounded-lg bg-white/30">
                <h2 className="font-serif text-2xl text-charcoal mb-3">No products found</h2>
                <p className="text-charcoal/60 mb-6 max-w-sm font-sans text-sm">
                  We couldn't find any products matching your selected filters. Try clearing some filters or searching for something else.
                </p>
                <Button 
                  variant="outline" 
                  onClick={filters.clearAll}
                >
                  Clear All Filters
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
