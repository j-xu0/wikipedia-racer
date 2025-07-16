function formatTime(ms) {
    const totalSeconds = ms / 1000;
    if( totalSeconds < 60) return `${totalSeconds.toFixed(2)} sec`;
    const totalMinutes = totalSeconds / 60;
    if( totalMinutes < 60) return `${totalMinutes.toFixed(2)} min`;
    const totalHours = totalMinutes / 60;
    if( totalHours < 24) return `${totalHours.toFixed(2)} hr`;
    const totalDays = Math.floor(totalHours / 24);
    return `${totalDays} d`;
}


module.exports.formatTime = formatTime;