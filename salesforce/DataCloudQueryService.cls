/**
 * REST API to query Data Cloud
 */
@RestResource(urlMapping='/datacloud/query/*')
global class DataCloudQueryService {
    
    @HttpPost
    global static QueryResponse executeQuery(QueryRequest request) {
        try {
            String query = 'SELECT ' + String.join(request.fields, ', ') + 
                          ' FROM "' + request.fromObject + '"';
            
            if (request.whereClause != null) {
                query += ' WHERE ' + request.whereClause;
            }
            
            query += ' ORDER BY "' + request.orderBy + '" LIMIT ' + request.limitCount + ' OFFSET ' + request.offsetCount;
            
            ConnectApi.CdpQueryInput queryInput = new ConnectApi.CdpQueryInput();
            queryInput.sql = query;
            ConnectApi.CdpQueryOutputV2 queryOutput = ConnectApi.CdpQuery.queryAnsiSqlV2(queryInput);
            
            List<List<Object>> records = new List<List<Object>>();
            if (queryOutput != null && queryOutput.data != null) {
                for (ConnectApi.CdpQueryV2Row row : queryOutput.data) {
                    String rowJson = JSON.serialize(row);
                    List<Object> values = (List<Object>) JSON.deserializeUntyped(rowJson);
                    records.add(values);
                }
            }
            
            return new QueryResponse(true, records, 0, null);
            
        } catch (Exception e) {
            return new QueryResponse(false, new List<List<Object>>(), 0, e.getMessage());
        }
    }
    
    global class QueryRequest {
        public List<String> fields;
        public String fromObject;
        public String whereClause;
        public String orderBy;
        public Integer limitCount;
        public Integer offsetCount;
    }
    
    global class QueryResponse {
        public Boolean success;
        public List<List<Object>> data;
        public Integer rowCount;
        public String error;
        
        public QueryResponse(Boolean success, List<List<Object>> data, Integer rowCount, String error) {
            this.success = success;
            this.data = data;
            this.rowCount = rowCount;
            this.error = error;
        }
    }
}
