import { useState, useEffect } from 'react';
import { FaUsers, FaChartLine, FaClock, FaCalendarAlt, FaSync, FaExclamationTriangle, FaCheckCircle, FaArrowUp } from 'react-icons/fa';
import { Bar, Line, Doughnut } from 'react-chartjs-2';
import {
    Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement,
    BarElement, ArcElement, Title, Tooltip, Legend, Filler
} from 'chart.js';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Title, Tooltip, Legend, Filler);

const crowdColors = {
    Low: { bg: 'bg-green-50', text: 'text-green-700', border: 'border-green-200', bar: '#22c55e', badge: 'bg-green-100 text-green-700' },
    Medium: { bg: 'bg-yellow-50', text: 'text-yellow-700', border: 'border-yellow-200', bar: '#f59e0b', badge: 'bg-yellow-100 text-yellow-700' },
    High: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200', bar: '#ef4444', badge: 'bg-red-100 text-red-700' },
};

const chartBase = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
        legend: { labels: { font: { family: 'Inter', size: 11 }, color: '#9CA3AF' } },
    },
    scales: {
        x: { grid: { display: false }, ticks: { font: { family: 'Inter', size: 10 }, color: '#9CA3AF' } },
        y: { grid: { color: '#E5E7EB40' }, ticks: { font: { family: 'Inter', size: 10 }, color: '#9CA3AF' } },
    },
};

export default function CrowdPredictions() {
    const [predictions, setPredictions] = useState(null);
    const [bookingStats, setBookingStats] = useState(null);
    const [slotAnalysis, setSlotAnalysis] = useState(null);
    const [visitorTrends, setVisitorTrends] = useState(null);
    const [selectedDate, setSelectedDate] = useState(() => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        return d.toISOString().split('T')[0];
    });
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const fetchAllData = async () => {
        try {
            const [predRes, statsRes, slotsRes, trendsRes] = await Promise.all([
                fetch(`/api/admin/crowd-predictions?date=${selectedDate}`).then(r => r.json()),
                fetch('/api/admin/booking-stats').then(r => r.json()),
                fetch('/api/admin/slot-analysis').then(r => r.json()),
                fetch('/api/admin/visitor-trends?days=14').then(r => r.json()),
            ]);

            setPredictions(predRes);
            setBookingStats(statsRes);
            setSlotAnalysis(slotsRes);
            setVisitorTrends(trendsRes);
        } catch (err) {
            console.error('Failed to fetch data:', err);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        setLoading(true);
        fetchAllData();
    }, [selectedDate]);

    const handleRefresh = () => {
        setRefreshing(true);
        fetchAllData();
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-20">
                <div className="text-center">
                    <div className="w-12 h-12 border-4 border-gold border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-lgray-dark">Loading crowd predictions...</p>
                </div>
            </div>
        );
    }

    // Booking stats cards
    const statsCards = bookingStats ? [
        { label: 'Today\'s Bookings', value: bookingStats.today?.bookings || 0, sub: `${bookingStats.today?.visitors || 0} visitors`, icon: FaCalendarAlt, color: 'bg-royal' },
        { label: 'This Week', value: bookingStats.thisWeek?.bookings || 0, sub: `${bookingStats.thisWeek?.visitors || 0} visitors`, icon: FaChartLine, color: 'bg-green-600' },
        { label: 'This Month', value: bookingStats.thisMonth?.bookings || 0, sub: `${bookingStats.thisMonth?.visitors || 0} visitors`, icon: FaUsers, color: 'bg-gold' },
        { label: 'Total Expected', value: predictions?.summary?.totalExpectedVisitors || 0, sub: `Peak: ${predictions?.summary?.peakSlot?.split(' - ')[0] || 'N/A'}`, icon: FaClock, color: 'bg-navy' },
    ] : [];

    // Prediction bar chart
    const predictionChartData = predictions?.predictions ? {
        labels: predictions.predictions.map(p => p.timeSlot.split(' - ')[0]),
        datasets: [{
            label: 'Predicted Visitors',
            data: predictions.predictions.map(p => p.predictedVisitors),
            backgroundColor: predictions.predictions.map(p => crowdColors[p.crowdLevel]?.bar || '#6b7280'),
            borderRadius: 8,
            maxBarThickness: 50,
        }, {
            label: 'Max Capacity',
            data: predictions.predictions.map(() => 120),
            backgroundColor: 'rgba(156, 163, 175, 0.15)',
            borderRadius: 8,
            maxBarThickness: 50,
        }],
    } : null;

    // Visitor trends line chart
    const trendsChartData = visitorTrends?.trends ? {
        labels: visitorTrends.trends.map(t => {
            const d = new Date(t.date);
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        }),
        datasets: [{
            label: 'Visitors',
            data: visitorTrends.trends.map(t => t.visitors),
            borderColor: '#D4AF37',
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
            fill: true,
            tension: 0.4,
            pointBackgroundColor: '#D4AF37',
            pointBorderColor: '#fff',
            pointBorderWidth: 2,
            pointRadius: 4,
        }, {
            label: 'Bookings',
            data: visitorTrends.trends.map(t => t.bookings),
            borderColor: '#1E3A8A',
            backgroundColor: 'rgba(30, 58, 138, 0.1)',
            fill: true,
            tension: 0.4,
            pointBackgroundColor: '#1E3A8A',
            pointBorderColor: '#fff',
            pointBorderWidth: 2,
            pointRadius: 4,
        }],
    } : null;

    // Crowd level distribution doughnut
    const crowdDistribution = predictions?.predictions ? (() => {
        const counts = { Low: 0, Medium: 0, High: 0 };
        predictions.predictions.forEach(p => { counts[p.crowdLevel]++; });
        return {
            labels: ['Low', 'Medium', 'High'],
            datasets: [{
                data: [counts.Low, counts.Medium, counts.High],
                backgroundColor: ['#22c55e', '#f59e0b', '#ef4444'],
                borderWidth: 0,
                hoverOffset: 8,
            }],
        };
    })() : null;

    return (
        <div className="space-y-6">
            {/* Header with date picker and refresh */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                    <h2 className="text-xl font-heading font-bold text-navy">ML Crowd Predictions</h2>
                    <p className="text-sm text-lgray-dark mt-1">
                        {predictions?.source === 'fallback'
                            ? '⚠️ ML service offline — showing estimated data'
                            : predictions?.source === 'synthetic'
                                ? '🔬 Trained on synthetic data (insufficient real bookings)'
                                : '✅ Trained on real booking data'}
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <input
                        type="date"
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                        className="input-field text-sm !py-2 !px-3"
                    />
                    <button
                        onClick={handleRefresh}
                        disabled={refreshing}
                        className="flex items-center gap-2 px-4 py-2 bg-navy text-gold rounded-xl text-sm font-medium hover:bg-royal transition-colors disabled:opacity-50 cursor-pointer"
                    >
                        <FaSync className={refreshing ? 'animate-spin' : ''} size={12} />
                        Refresh
                    </button>
                </div>
            </div>

            {/* Stats Cards */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {statsCards.map((stat, i) => (
                    <div key={i} className="stat-card">
                        <div className="flex items-center justify-between mb-3">
                            <div className={`w-10 h-10 ${stat.color} rounded-xl flex items-center justify-center`}>
                                <stat.icon className="text-white text-lg" />
                            </div>
                        </div>
                        <p className="text-2xl font-bold text-navy">{typeof stat.value === 'number' ? stat.value.toLocaleString() : stat.value}</p>
                        <p className="text-xs text-lgray-dark mt-1">{stat.label}</p>
                        <p className="text-xs text-green-500 font-medium mt-0.5">{stat.sub}</p>
                    </div>
                ))}
            </div>

            {/* Crowd Prediction Cards */}
            {predictions?.predictions && (
                <div className="admin-card">
                    <h3 className="font-heading font-bold text-navy mb-4">
                        Predicted Crowd Levels — {new Date(selectedDate).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                    </h3>
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {predictions.predictions.map((p, i) => {
                            const colors = crowdColors[p.crowdLevel] || crowdColors.Medium;
                            return (
                                <div key={i} className={`p-4 rounded-xl border-2 ${colors.border} ${colors.bg} transition-all hover:shadow-md`}>
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-sm font-semibold text-navy">{p.timeSlot}</span>
                                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${colors.badge}`}>
                                            {p.crowdLevel}
                                        </span>
                                    </div>
                                    <div className="flex items-end justify-between">
                                        <div>
                                            <p className="text-2xl font-bold text-navy">{p.predictedVisitors}</p>
                                            <p className="text-xs text-lgray-dark">expected visitors</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-sm font-medium text-lgray-dark">{p.occupancyPercent}%</p>
                                            <p className="text-xs text-lgray-dark">capacity</p>
                                        </div>
                                    </div>
                                    {/* Capacity bar */}
                                    <div className="mt-3 h-2 bg-white/60 rounded-full overflow-hidden">
                                        <div
                                            className="h-full rounded-full transition-all duration-1000"
                                            style={{
                                                width: `${Math.min(p.occupancyPercent, 100)}%`,
                                                backgroundColor: colors.bar
                                            }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Charts Row */}
            <div className="grid lg:grid-cols-3 gap-6">
                {/* Prediction Bar Chart */}
                {predictionChartData && (
                    <div className="lg:col-span-2 admin-card">
                        <h3 className="font-heading font-bold text-navy mb-4">Booking Distribution by Time Slot</h3>
                        <div className="h-72">
                            <Bar data={predictionChartData} options={{
                                ...chartBase,
                                plugins: {
                                    ...chartBase.plugins,
                                    legend: { ...chartBase.plugins.legend, display: true },
                                },
                                scales: {
                                    ...chartBase.scales,
                                    y: { ...chartBase.scales.y, beginAtZero: true, max: 140 }
                                }
                            }} />
                        </div>
                    </div>
                )}

                {/* Crowd Distribution Doughnut */}
                {crowdDistribution && (
                    <div className="admin-card">
                        <h3 className="font-heading font-bold text-navy mb-4">Crowd Level Distribution</h3>
                        <div className="h-72 flex items-center justify-center">
                            <Doughnut data={crowdDistribution} options={{
                                responsive: true,
                                maintainAspectRatio: false,
                                cutout: '65%',
                                plugins: {
                                    legend: { position: 'bottom', labels: { padding: 16, font: { size: 12, family: 'Inter' }, color: '#9CA3AF' } },
                                },
                            }} />
                        </div>
                    </div>
                )}
            </div>

            {/* Visitor Trends */}
            {trendsChartData && (
                <div className="admin-card">
                    <h3 className="font-heading font-bold text-navy mb-4">Booking Trends (Last 14 Days)</h3>
                    <div className="h-72">
                        <Line data={trendsChartData} options={chartBase} />
                    </div>
                </div>
            )}

            {/* Peak Hours & Summary */}
            <div className="grid lg:grid-cols-2 gap-6">
                {/* Remaining Capacity */}
                {predictions?.predictions && (
                    <div className="admin-card">
                        <h3 className="font-heading font-bold text-navy mb-4">Remaining Capacity per Slot</h3>
                        <div className="space-y-3">
                            {predictions.predictions.map((p, i) => {
                                const remaining = 120 - p.predictedVisitors;
                                const pct = (remaining / 120) * 100;
                                return (
                                    <div key={i} className="flex items-center gap-3">
                                        <span className="text-xs font-medium text-lgray-dark w-28 shrink-0">{p.timeSlot.split(' - ')[0]}</span>
                                        <div className="flex-1 h-3 bg-gray-100 rounded-full overflow-hidden">
                                            <div
                                                className="h-full rounded-full transition-all duration-700"
                                                style={{
                                                    width: `${pct}%`,
                                                    backgroundColor: pct > 60 ? '#22c55e' : pct > 30 ? '#f59e0b' : '#ef4444'
                                                }}
                                            />
                                        </div>
                                        <span className="text-xs font-bold text-navy w-12 text-right">{remaining}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Peak Visiting Hours */}
                {predictions?.predictions && (
                    <div className="admin-card">
                        <h3 className="font-heading font-bold text-navy mb-4">Peak Visiting Hours</h3>
                        <div className="space-y-3">
                            {[...predictions.predictions]
                                .sort((a, b) => b.predictedVisitors - a.predictedVisitors)
                                .map((p, i) => {
                                    const colors = crowdColors[p.crowdLevel];
                                    return (
                                        <div key={i} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl hover:bg-gold/5 transition-colors">
                                            <div className="flex items-center gap-3">
                                                <span className="w-7 h-7 bg-navy rounded-lg flex items-center justify-center text-gold font-bold text-xs">
                                                    {i + 1}
                                                </span>
                                                <div>
                                                    <p className="text-sm font-medium text-navy">{p.timeSlot}</p>
                                                    <p className="text-xs text-lgray-dark">{p.predictedVisitors} predicted visitors</p>
                                                </div>
                                            </div>
                                            <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${colors.badge}`}>
                                                {p.crowdLevel}
                                            </span>
                                        </div>
                                    );
                                })}
                        </div>
                    </div>
                )}
            </div>

            {/* Model Info Footer */}
            {predictions && (
                <div className="admin-card bg-navy/5">
                    <div className="flex items-center gap-2 text-xs text-lgray-dark">
                        <FaCheckCircle className="text-green-500" />
                        <span>
                            Model source: <strong>{predictions.source}</strong>
                            {predictions.summary && ` • Average: ${predictions.summary.averageVisitors} visitors/slot`}
                            {predictions.summary && ` • Peak: ${predictions.summary.peakSlot} (${predictions.summary.peakVisitors} visitors)`}
                        </span>
                    </div>
                </div>
            )}
        </div>
    );
}
