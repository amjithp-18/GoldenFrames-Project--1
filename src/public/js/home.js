/**
 * home.js – GoldenFrames Home Page
 * Handles: navbar scroll effect, horizontal scroll buttons, hamburger menu
 */
(function () {
    'use strict';

    /* ── Navbar scroll shadow ── */
    const navbar = document.getElementById('gf-navbar');
    const onScroll = () => {
        navbar.classList.toggle('scrolled', window.scrollY > 60);
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    /* ── Horizontal scroll – Trending ── */
    const trendingTrack = document.getElementById('trending-track');
    document.getElementById('trending-prev')?.addEventListener('click', () => {
        trendingTrack.scrollBy({ left: -220, behavior: 'smooth' });
    });
    document.getElementById('trending-next')?.addEventListener('click', () => {
        trendingTrack.scrollBy({ left: 220, behavior: 'smooth' });
    });

    /* ── Hamburger toggle ── */
    const hamburger = document.getElementById('gf-hamburger');
    const navLinks  = document.getElementById('gf-nav-links');
    hamburger?.addEventListener('click', () => {
        const open = hamburger.getAttribute('aria-expanded') === 'true';
        hamburger.setAttribute('aria-expanded', String(!open));
        navLinks.classList.toggle('mobile-open', !open);
    });

    /* ── Active nav link on scroll ── */
    const sections = document.querySelectorAll('section[id]');
    const navItems = document.querySelectorAll('.gf-nav-link[href^="#"]');
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                navItems.forEach(a => {
                    a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id);
                });
            }
        });
    }, { rootMargin: '-40% 0px -55% 0px' });
    sections.forEach(s => observer.observe(s));

    /* ── Filter search ── */
    document.getElementById('filter-search-btn')?.addEventListener('click', () => {
        const movie  = document.getElementById('filter-movie')?.value.trim();
        const date   = document.getElementById('filter-date')?.value;
        const time   = document.getElementById('filter-time')?.value;
        const genre  = document.getElementById('filter-genre')?.value;
        // Real implementation: build query params and navigate
        console.log('Search:', { movie, date, time, genre });
    });

    /* ── Fade-in on scroll (Intersection Observer) ── */
    const fadeEls = document.querySelectorAll(
        '.gf-movie-card, .gf-showing-card, .gf-feature-item, .gf-location-card, .gf-coming-card'
    );
    const fadeObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.style.opacity = '1';
                entry.target.style.transform = entry.target.style.transform?.replace('translateY(20px)', '') || '';
                fadeObserver.unobserve(entry.target);
            }
        });
    }, { threshold: 0.12 });

    fadeEls.forEach(el => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
        el.style.transform = 'translateY(20px)';
        fadeObserver.observe(el);
    });

})();
