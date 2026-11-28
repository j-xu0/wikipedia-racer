function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let i = -1;
    do {
        bytes = bytes / 1024;
        i++;
    } while (bytes >= 1024 && i < units.length - 1);
    return `${bytes.toFixed(2)} ${units[i]}`;
}

function formatTime(ms) {
    const totalSeconds = ms / 1000;
    if (totalSeconds < 60) return `${totalSeconds.toFixed(2)} sec`;
    const totalMinutes = totalSeconds / 60;
    if (totalMinutes < 60) return `${totalMinutes.toFixed(2)} min`;
    const totalHours = totalMinutes / 60;
    if (totalHours < 24) return `${totalHours.toFixed(2)} hr`;
    const totalDays = Math.floor(totalHours / 24);
    return `${totalDays} d`;
}

function commaFormatter(num) {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

module.exports = {
    formatBytes,
    formatTime,
    commaFormatter
};