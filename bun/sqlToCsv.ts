import { Database } from "bun:sqlite";
import { createWriteStream } from "node:fs";
import { appendFileSync, writeFileSync } from "node:fs";

const db = new Database("entries.db");

// Batch processing configuration
const BATCH_SIZE = 10000;
const RECORD_LIMIT = 2_000_000;

// Set this flag to true to filter relationships to only those where both nodes exist in the nodes CSV
const FILTER_RELATIONSHIPS_TO_EXISTING_NODES = true;

const t1 = performance.now();

async function exportToCSV() {
// Helper function to parse outlinks
function parseOutlinks(outlinks: string | null): string[] {
  if (!outlinks) return [];
  if (typeof outlinks === 'string') {
    try {
      return JSON.parse(outlinks);
    } catch (error) {
      console.error(`Error parsing outlinks:`, error);
      return [];
    }
  }
  return Array.isArray(outlinks) ? outlinks : [];
}

// Helper function to escape CSV fields
function escapeCsvField(field: string | null): string {
  if (field == null) return '';
  // Escape double quotes by doubling them, and wrap in quotes if contains comma, quote, or newline
  const needsQuotes = /[",\n]/.test(field);
  let escaped = field.replace(/"/g, '""');
  if (needsQuotes) {
    escaped = `"${escaped}"`;
  }
  return escaped;
}

// Get total count and calculate batches
const totalCountResult = db.query("SELECT COUNT(*) as count FROM entries").get() as { count: number };
const totalCount = Math.min(totalCountResult.count, RECORD_LIMIT);
const totalBatches = Math.ceil(totalCount / BATCH_SIZE);

console.log(`Processing ${totalCount} entries in ${totalBatches} batches of ${BATCH_SIZE}`);

// Write nodes to CSV file in batches for memory efficiency
const headers = "url:ID,title";
const filePath = "nodes.csv";

// Initialize the file with headers using synchronous write for better performance
writeFileSync(filePath, `${headers}\n`, 'utf8');

// Use memory-safe batching with periodic writes
const validNodeUrls = new Set<string>();
let nodesBuffer = '';
const NODES_MEMORY_SAFE_BATCH_SIZE = 5; // Write to file every 5 batches to avoid memory issues

for (let batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
  const offset = batchIndex * BATCH_SIZE;
  const batch = db.query("SELECT url, title FROM entries WHERE url IS NOT NULL AND title IS NOT NULL AND (OUTLINKS IS NOT NULL AND OUTLINKS != '[]') ORDER BY id LIMIT ? OFFSET ?")
    .all(BATCH_SIZE, offset) as { url: string; title: string | null }[];
  
  // Build batch content as string for better performance
  let batchContent = '';
  batch.forEach((entry) => {
    batchContent += `${escapeCsvField(entry.url)},${escapeCsvField(entry.title)}\n`;
    validNodeUrls.add(entry.url);
  });
  
  nodesBuffer += batchContent;
  
  // Write to file periodically to avoid memory issues
  if (batchIndex % NODES_MEMORY_SAFE_BATCH_SIZE === 0 || batchIndex === totalBatches - 1) {
    if (nodesBuffer) {
      // Append to existing file using synchronous append for better performance
      appendFileSync(filePath, nodesBuffer, 'utf8');
      nodesBuffer = ''; // Clear buffer after writing
    }
  }
  
  // Allow garbage collection between batches
  if (batchIndex % 5 === 0) {
    Bun.gc(false);
  }
}

console.log(`CSV file created at ${filePath}`);

Bun.gc(false);


// Write relationships to CSV file in batches for memory efficiency
const relationshipsFilePath = "relationships.csv";
const relationshipsHeaders = ":START_ID,:END_ID,:TYPE";

// Initialize the file with headers using synchronous write for better performance
writeFileSync(relationshipsFilePath, `${relationshipsHeaders}\n`, 'utf8');

// Process relationships in smaller memory-safe batches
const MEMORY_SAFE_BATCH_SIZE = 3; // Write to file every 3 batches to avoid memory issues
let relationshipsBuffer = '';

for (let batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
  const offset = batchIndex * BATCH_SIZE;
  const batch = db.query("SELECT url, outlinks FROM entries ORDER BY id LIMIT ? OFFSET ?")
    .all(BATCH_SIZE, offset) as { url: string; outlinks: string | null }[];
  
  // Build batch content as string for better performance
  let batchContent = '';
  batch.forEach((entry) => {
    const outlinksArr = parseOutlinks(entry.outlinks);
    if (outlinksArr.length === 0) return;
    
    outlinksArr.forEach((outlinkUrl: string) => {
      if (FILTER_RELATIONSHIPS_TO_EXISTING_NODES && !validNodeUrls.has(outlinkUrl)) return;
      batchContent += `${escapeCsvField(entry.url)},${escapeCsvField(outlinkUrl)},LINKS_TO\n`;
    });
  });
  
  relationshipsBuffer += batchContent;
  
  // Write to file periodically to avoid memory issues
  if (batchIndex % MEMORY_SAFE_BATCH_SIZE === 0 || batchIndex === totalBatches - 1) {
    if (relationshipsBuffer) {
      // Append to existing file using synchronous append for better performance
      appendFileSync(relationshipsFilePath, relationshipsBuffer, 'utf8');
      relationshipsBuffer = ''; // Clear buffer after writing
    }
  }
  
  // Allow garbage collection between batches
  if (batchIndex % 5 === 0) {
    Bun.gc(false);
  }
}

console.log(`Relationships CSV file created at ${relationshipsFilePath}`);

const t2 = performance.now();
console.log(`Execution time: ${t2 - t1} ms`);

// Close the database connection
db.close();
}

// Run the export
exportToCSV().catch(console.error);
