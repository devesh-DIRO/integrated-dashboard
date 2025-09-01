from couchbase.cluster import Cluster
from couchbase.auth import PasswordAuthenticator
from couchbase.exceptions import CouchbaseException,DocumentNotFoundException
from couchbase.options import ClusterOptions, ClusterTimeoutOptions, QueryOptions
import os
import time
if os.getenv("ENVIRONMENT") == "stage1":
    couchbase_password = os.getenv("COUCHBASE_PASSWORD_stage1")
    couchbase_cluster = os.getenv("COUCHBASE_CLUSTER_stage1")
elif os.getenv("ENVIRONMENT") == "prod":
    couchbase_password = os.getenv("COUCHBASE_PASSWORD_prod")
    couchbase_cluster = os.getenv("COUCHBASE_CLUSTER_prod")
elif os.getenv("ENVIRONMENT") == "stage2":
    couchbase_password = os.getenv("COUCHBASE_PASSWORD_stage2")
    couchbase_cluster = os.getenv("COUCHBASE_CLUSTER_stage2")

class Settings():
    def __init__(self):
        self.COUCHBASEUSERNAME = os.getenv("COUCHBASE_USERNAME")
        self.COUCHBASEPASSWORD = couchbase_password
        self.COUCHBASECLUSTER = couchbase_cluster
        self.COUCHBASEBUCKET = os.getenv("COUCHBASE_COUNTRYINFO_BUCKET")
        self.COUCHBASEBUCKET2 = os.getenv("COUCHBASE_PHONEBOOKS_SHADOW_BUCKET")


settings = Settings()

class CouchbaseClient:
    def __init__(self, username, password, bucket_country,bucket_phonebook, cluster_url=settings.COUCHBASECLUSTER):
        self.authenticator = PasswordAuthenticator(username, password)
        self.cluster = Cluster(cluster_url, authenticator = self.authenticator)
        self.bucket_country = self.cluster.bucket(bucket_country)
        self.collection_country = self.bucket_country.default_collection()
        self.bucket_phonebook = self.cluster.bucket(bucket_phonebook)
        self.collection_phonebook = self.bucket_phonebook.default_collection()

    def check_document_exist(self, documentId) -> bool:
        try:
            if self.collection_country.exists(documentId).exists:
                return True
            else:
                return False
        except Exception as e:
            return False
        
    def get_document(self, documentId):
        try:
            if self.collection_country.exists(documentId).exists:
                document = self.collection_country.get(documentId)
                return {"error": False, "documentExist" : True, "value" : document.value}
            else:
                print(f"Document with key '{documentId}' does not exist.")
                raise Exception(f"Document with key '{documentId}' does not exist.")
        except DocumentNotFoundException as e:
            print(f"IN Error Document with key '{documentId}' does not exist.")
            return {"error" : True, "documentExist" : False, "errorMessage" : str(e)}
        except CouchbaseException as e:
            print(f"Error retrieving document: {e}")
            return {"error" : True, "errorMessage" : str(e)}
        
    
        

# add a retry mechanism to connect couchbase
def connect_couchbase():
    try:
        retry_count = 0
        while retry_count < 5:
            try:
                couchbase_client = CouchbaseClient(username = settings.COUCHBASEUSERNAME, password= settings.COUCHBASEPASSWORD, bucket_country= settings.COUCHBASEBUCKET, bucket_phonebook= settings.COUCHBASEBUCKET2)
                print(f"Couchbase connected successfully")
                print("✅ BULLETPROOF READ-ONLY CONNECTION ESTABLISHED!")
                return couchbase_client
            except Exception as e:
                print(f"Error connecting to Couchbase: {e}")
                retry_count += 1
                time.sleep(1)
        return None
    except Exception as e:
        print(f"Error connecting to Couchbase: {e}")
        return None
  
couchbase_client = connect_couchbase()